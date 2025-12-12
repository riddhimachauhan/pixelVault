import base64
import os
import struct
import shutil
from fastapi import FastAPI, File, UploadFile, Form, HTTPException, APIRouter
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.backends import default_backend
from Crypto.Util import number
from Crypto.Hash import SHA256
import tempfile
import traceback

app = FastAPI()

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

router = APIRouter()

# Generate DH parameters once at startup
print("Generating DH parameters...")
p = number.getPrime(2048)
g = 2
print(f"DH parameters generated: p has {len(str(p))} digits")

MARKER = b"ENCRYPTED_TEXT_START"

class DHParams(BaseModel):
    p: str
    g: str

@router.get("/dh-params/", response_model=DHParams)
async def get_dh_params():
    """Return Diffie-Hellman parameters (p, g) for key exchange"""
    print("DH params requested")
    return DHParams(p=str(p), g=str(g))


def derive_aes_key_from_shared_secret(shared_secret_b64: str) -> bytes:
    """Derive AES-256 key from shared secret using SHA-256"""
    shared_bytes = base64.b64decode(shared_secret_b64)
    hash_obj = SHA256.new(shared_bytes)
    # Return 32 bytes for AES-256
    return hash_obj.digest()


def encrypt_text_aes(text: str, shared_secret_b64: str) -> bytes:
    """Encrypt text using AES-256-GCM derived from shared secret"""
    key = derive_aes_key_from_shared_secret(shared_secret_b64)
    nonce = os.urandom(12)  # 96-bit nonce for GCM

    cipher = Cipher(algorithms.AES(key), modes.GCM(nonce), backend=default_backend())
    encryptor = cipher.encryptor()
    
    encrypted_text = encryptor.update(text.encode('utf-8')) + encryptor.finalize()
    
    # Combine: nonce + tag + encrypted_text
    result = nonce + encryptor.tag + encrypted_text
    return base64.b64encode(result)


def decrypt_text_aes(encrypted_data_b64: bytes, shared_secret_b64: str) -> str:
    """Decrypt text using AES-256-GCM derived from shared secret"""
    key = derive_aes_key_from_shared_secret(shared_secret_b64)
    
    # Decode base64
    combined = base64.b64decode(encrypted_data_b64)
    
    # Extract nonce (12 bytes), tag (16 bytes), and ciphertext
    nonce = combined[:12]
    tag = combined[12:28]
    encrypted_text = combined[28:]

    cipher = Cipher(algorithms.AES(key), modes.GCM(nonce, tag), backend=default_backend())
    decryptor = cipher.decryptor()
    
    decrypted_text = decryptor.update(encrypted_text) + decryptor.finalize()
    return decrypted_text.decode('utf-8')


def embed_text_in_exe(exe_path: str, text: str, shared_secret_b64: str, output_path: str):
    """Embed encrypted text into EXE file"""
    encrypted_data = encrypt_text_aes(text, shared_secret_b64)
    encrypted_length = struct.pack('I', len(encrypted_data))

    with open(exe_path, 'rb') as exe:
        exe_data = exe.read()

    with open(output_path, 'wb') as exe_out:
        exe_out.write(exe_data)
        exe_out.write(MARKER)
        exe_out.write(encrypted_length)
        exe_out.write(encrypted_data)


def extract_text_from_exe(exe_path: str, shared_secret_b64: str) -> str:
    """Extract and decrypt text from EXE file"""
    with open(exe_path, "rb") as exe:
        exe_data = exe.read()

    marker_index = exe_data.rfind(MARKER)
    if marker_index == -1:
        raise ValueError("Marker not found. File might be corrupted or not properly encoded.")

    offset = marker_index + len(MARKER)
    encrypted_length = struct.unpack('I', exe_data[offset:offset+4])[0]
    offset += 4
    
    encrypted_data = exe_data[offset:offset+encrypted_length]

    try:
        return decrypt_text_aes(encrypted_data, shared_secret_b64)
    except Exception as e:
        print(f"Error decrypting: {e}")
        traceback.print_exc()
        raise ValueError("Decryption failed - incorrect key or corrupted data")


@router.post("/encode/")
async def encrypt_file(
    exe_file: UploadFile = File(...),
    text: str = Form(...),
    shared_secret_b64: str = Form(...),
):
    """Encrypt text and embed into EXE using AES"""
    try:
        print(f"Encoding request: text length={len(text)}, file={exe_file.filename}")
        
        # Save uploaded EXE
        original_exe_path = tempfile.NamedTemporaryFile(delete=False, suffix='.exe').name
        with open(original_exe_path, "wb") as buffer:
            shutil.copyfileobj(exe_file.file, buffer)

        # Encrypt and embed
        encrypted_exe_path = tempfile.NamedTemporaryFile(delete=False, suffix='.exe').name
        embed_text_in_exe(original_exe_path, text, shared_secret_b64, encrypted_exe_path)

        print("Encoding successful")
        
        # Clean up original
        os.unlink(original_exe_path)

        # Return encrypted EXE
        output_filename = f"encrypted_{exe_file.filename}"
        
        def iterfile():
            with open(encrypted_exe_path, 'rb') as f:
                yield from f
            os.unlink(encrypted_exe_path)

        return StreamingResponse(
            iterfile(),
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{output_filename}"'}
        )

    except Exception as e:
        print(f"Encoding error: {str(e)}")
        traceback.print_exc()
        raise HTTPException(500, f"Encryption failed: {str(e)}")


@router.post("/decode/")
async def extract_text_endpoint(
    exe_file: UploadFile = File(...),
    shared_secret_b64: str = Form(...),
):
    """Extract and decrypt text from EXE using AES"""
    try:
        print(f"Decoding request: file={exe_file.filename}")
        
        # Save uploaded EXE
        input_path = tempfile.NamedTemporaryFile(delete=False, suffix='.exe').name
        with open(input_path, "wb") as f:
            content = await exe_file.read()
            f.write(content)

        # Extract and decrypt
        extracted_text = extract_text_from_exe(input_path, shared_secret_b64)

        # Clean up
        os.unlink(input_path)

        print(f"Decoding successful: message length={len(extracted_text)}")
        return {"extracted_text": extracted_text}

    except ValueError as e:
        print(f"Decoding error: {str(e)}")
        raise HTTPException(400, str(e))
    except Exception as e:
        print(f"Decoding error: {str(e)}")
        traceback.print_exc()
        raise HTTPException(500, f"Decryption failed: {str(e)}")


app.include_router(router, prefix="/exe_txt")


@app.get("/")
async def root():
    return {
        "status": "EXE Steganography Server Running",
        "encryption": "AES-256-GCM with Diffie-Hellman key exchange",
        "endpoints": [
            "/exe_txt/dh-params/",
            "/exe_txt/encode/",
            "/exe_txt/decode/"
        ]
    }


if __name__ == "__main__":
    import uvicorn
    print("Starting server on http://0.0.0.0:8000")
    uvicorn.run(app, host="0.0.0.0", port=8000)