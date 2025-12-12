import base64
import wave
import struct
import os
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
    return hash_obj.digest()  # 32 bytes for AES-256


def encrypt_text_aes(text: str, shared_secret_b64: str) -> bytes:
    """Encrypt text using AES-256-GCM"""
    key = derive_aes_key_from_shared_secret(shared_secret_b64)
    nonce = os.urandom(12)

    cipher = Cipher(algorithms.AES(key), modes.GCM(nonce), backend=default_backend())
    encryptor = cipher.encryptor()
    encrypted_text = encryptor.update(text.encode('utf-8')) + encryptor.finalize()

    # Combine: nonce + tag + encrypted_text
    result = nonce + encryptor.tag + encrypted_text
    return base64.b64encode(result)


def decrypt_text_aes(encrypted_data_b64: bytes, shared_secret_b64: str) -> str:
    """Decrypt text using AES-256-GCM"""
    key = derive_aes_key_from_shared_secret(shared_secret_b64)
    
    combined = base64.b64decode(encrypted_data_b64)
    nonce = combined[:12]
    tag = combined[12:28]
    encrypted_text = combined[28:]

    cipher = Cipher(algorithms.AES(key), modes.GCM(nonce, tag), backend=default_backend())
    decryptor = cipher.decryptor()
    decrypted_text = decryptor.update(encrypted_text) + decryptor.finalize()
    
    return decrypted_text.decode('utf-8')


def embed_text_in_audio(audio_path: str, text: str, shared_secret_b64: str, output_path: str):
    """Embed encrypted text into audio file"""
    encrypted_data = encrypt_text_aes(text, shared_secret_b64)
    encrypted_length = struct.pack('I', len(encrypted_data))

    with wave.open(audio_path, 'rb') as audio:
        params = audio.getparams()
        frames = audio.readframes(audio.getnframes())

    with wave.open(output_path, 'wb') as audio_out:
        audio_out.setparams(params)
        audio_out.writeframes(encrypted_length + encrypted_data + frames)


def extract_text_from_audio(audio_path: str, shared_secret_b64: str) -> str:
    """Extract and decrypt text from audio file"""
    with wave.open(audio_path, "rb") as audio:
        frames = audio.readframes(audio.getnframes())
    
    encrypted_length = struct.unpack('I', frames[:4])[0]
    encrypted_data = frames[4:4 + encrypted_length]
    
    try:
        return decrypt_text_aes(encrypted_data, shared_secret_b64)
    except Exception as e:
        print(f"Error decrypting: {e}")
        traceback.print_exc()
        raise ValueError("Decryption failed - incorrect key or corrupted data")


@router.post("/encode/")
async def embed_text(
    audio_file: UploadFile = File(...),
    text: str = Form(...),
    shared_secret_b64: str = Form(...),
):
    """Encrypt text and embed into audio using AES"""
    try:
        print(f"Encoding request: text length={len(text)}")
        
        input_path = tempfile.NamedTemporaryFile(delete=False, suffix='.wav').name
        with open(input_path, "wb") as f:
            content = await audio_file.read()
            f.write(content)
        
        output_path = tempfile.NamedTemporaryFile(delete=False, suffix='.wav').name
        embed_text_in_audio(input_path, text, shared_secret_b64, output_path)
        
        print("Encoding successful")
        os.unlink(input_path)
        
        def iterfile():
            with open(output_path, 'rb') as f:
                yield from f
            os.unlink(output_path)
        
        return StreamingResponse(
            iterfile(),
            media_type="audio/wav",
            headers={"Content-Disposition": "attachment; filename=encrypted_audio.wav"}
        )
        
    except Exception as e:
        print(f"Encoding error: {str(e)}")
        traceback.print_exc()
        raise HTTPException(500, f"Encryption failed: {str(e)}")


@router.post("/decode/")
async def extract_text_endpoint(
    audio_file: UploadFile = File(...),
    shared_secret_b64: str = Form(...),
):
    """Extract and decrypt text from audio using AES"""
    try:
        print("Decoding request received")
        
        input_path = tempfile.NamedTemporaryFile(delete=False, suffix='.wav').name
        with open(input_path, "wb") as f:
            content = await audio_file.read()
            f.write(content)
        
        extracted_text = extract_text_from_audio(input_path, shared_secret_b64)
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


app.include_router(router, prefix="/audio_txt")


@app.get("/")
async def root():
    return {
        "status": "Audio Steganography Server Running",
        "encryption": "AES-256-GCM with Diffie-Hellman key exchange",
        "endpoints": [
            "/audio_txt/dh-params/",
            "/audio_txt/encode/",
            "/audio_txt/decode/"
        ]
    }


if __name__ == "__main__":
    import uvicorn
    print("Starting server on http://0.0.0.0:8000")
    uvicorn.run(app, host="0.0.0.0", port=8000)