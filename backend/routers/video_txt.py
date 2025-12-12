from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import StreamingResponse
import os, struct, tempfile, shutil, traceback
from Crypto.PublicKey import RSA
from Crypto.Cipher import PKCS1_OAEP
from pydantic import BaseModel

# 👇 THIS IS CRUCIAL
router = APIRouter()

MAGIC_MARKER = b"RSA_STEG_MARKER"

class RSAKeyPair(BaseModel):
    public_key: str
    private_key: str


@router.post("/generate-keys/", response_model=RSAKeyPair)
async def generate_rsa_keys():
    """Generate a 2048-bit RSA key pair."""
    key = RSA.generate(2048)
    private_key = key.export_key().decode()
    public_key = key.publickey().export_key().decode()
    return {"public_key": public_key, "private_key": private_key}


def encrypt_text(text: str, public_key_pem: str) -> bytes:
    """Encrypt text using RSA public key."""
    key = RSA.import_key(public_key_pem)
    cipher = PKCS1_OAEP.new(key)
    data = text.encode()
    chunk_size = 190
    encrypted_chunks = [cipher.encrypt(data[i:i+chunk_size]) for i in range(0, len(data), chunk_size)]
    payload = struct.pack("I", len(encrypted_chunks))
    for chunk in encrypted_chunks:
        payload += struct.pack("I", len(chunk)) + chunk
    return payload


def decrypt_text(data: bytes, private_key_pem: str) -> str:
    """Decrypt RSA encrypted data using private key."""
    key = RSA.import_key(private_key_pem)
    cipher = PKCS1_OAEP.new(key)
    offset = 0
    num_chunks = struct.unpack("I", data[offset:offset+4])[0]
    offset += 4
    decrypted = []
    for _ in range(num_chunks):
        l = struct.unpack("I", data[offset:offset+4])[0]
        offset += 4
        chunk = data[offset:offset+l]
        offset += l
        decrypted.append(cipher.decrypt(chunk))
    return b"".join(decrypted).decode()


@router.post("/encode/")
async def encode(video_file: UploadFile = File(...), text: str = Form(...), public_key_pem: str = Form(...)):
    """Encrypt text with RSA and embed in video file."""
    try:
        temp_in = tempfile.NamedTemporaryFile(delete=False, suffix=".mp4").name
        with open(temp_in, "wb") as f:
            shutil.copyfileobj(video_file.file, f)
        encrypted = encrypt_text(text, public_key_pem)
        encrypted_len = struct.pack("I", len(encrypted))
        temp_out = tempfile.NamedTemporaryFile(delete=False, suffix=".mp4").name
        with open(temp_in, "rb") as fin, open(temp_out, "wb") as fout:
            fout.write(fin.read())
            fout.write(MAGIC_MARKER + encrypted_len + encrypted)
        os.unlink(temp_in)

        def iterfile():
            with open(temp_out, "rb") as f:
                yield from f
            os.unlink(temp_out)

        return StreamingResponse(iterfile(), media_type="video/mp4", headers={
            "Content-Disposition": "attachment; filename=encrypted_video.mp4"
        })
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"Encryption failed: {e}")


@router.post("/decode/")
async def decode(video_file: UploadFile = File(...), private_key_pem: str = Form(...)):
    """Extract and decrypt RSA-encrypted text from video file."""
    try:
        temp_in = tempfile.NamedTemporaryFile(delete=False, suffix=".mp4").name
        with open(temp_in, "wb") as f:
            shutil.copyfileobj(video_file.file, f)
        data = open(temp_in, "rb").read()
        i = data.find(MAGIC_MARKER)
        if i == -1:
            raise ValueError("No hidden data found")
        offset = i + len(MAGIC_MARKER)
        l = struct.unpack("I", data[offset:offset+4])[0]
        offset += 4
        encrypted_data = data[offset:offset+l]
        text = decrypt_text(encrypted_data, private_key_pem)
        os.unlink(temp_in)
        return {"extracted_text": text}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"Decryption failed: {e}")
