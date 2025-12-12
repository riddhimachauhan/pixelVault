from fastapi import FastAPI, HTTPException, File, UploadFile, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from Crypto.Cipher import AES
from Crypto.Hash import SHA256
from Crypto import Random
from Crypto.Random import random
from Crypto.Util import number
from PIL import Image
from io import BytesIO
from starlette.responses import StreamingResponse
from fastapi import APIRouter
import base64

app = FastAPI()

# Enable CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

router = APIRouter()

# Use a safe large prime and generator for DH (fixed constants)
# In production, use well-known safe primes like RFC 3526 groups
p = number.getPrime(2048)
g = 2

class DHParams(BaseModel):
    p: str
    g: str

@router.get("/dh-params/", response_model=DHParams)
async def get_dh_params():
    """Return Diffie-Hellman parameters (p, g) for key exchange"""
    return DHParams(p=str(p), g=str(g))


headerText = "M6nMjy5THr2J"


def encrypt_bytes(key: bytes, plaintext: bytes) -> str:
    """Encrypt plaintext using AES-256-CBC"""
    IV = Random.new().read(AES.block_size)
    cipher = AES.new(key, AES.MODE_CBC, IV)
    pad_len = AES.block_size - len(plaintext) % AES.block_size
    plaintext += bytes([pad_len]) * pad_len
    ct = IV + cipher.encrypt(plaintext)
    return base64.b64encode(ct).decode()


def decrypt_bytes(key: bytes, data_b64: str) -> bytes:
    """Decrypt ciphertext using AES-256-CBC"""
    raw = base64.b64decode(data_b64)
    IV = raw[:AES.block_size]
    ct = raw[AES.block_size:]
    cipher = AES.new(key, AES.MODE_CBC, IV)
    pt = cipher.decrypt(ct)
    pad = pt[-1]
    return pt[:-pad]


def encode_image(image: Image.Image, data: str) -> Image.Image:
    """Encode data into image using LSB steganography"""
    pixels = list(image.getdata())
    binary_data = ''.join(format(ord(c), '08b') for c in data)
    binary_data += '1111111111111110'  # delimiter
    
    if len(binary_data) > len(pixels) * 3:
        raise ValueError("Data too large for image")
    
    new_pixels = []
    data_idx = 0
    
    for pixel in pixels:
        if data_idx < len(binary_data):
            r, g, b = pixel
            if data_idx < len(binary_data):
                r = (r & 0xFE) | int(binary_data[data_idx])
                data_idx += 1
            if data_idx < len(binary_data):
                g = (g & 0xFE) | int(binary_data[data_idx])
                data_idx += 1
            if data_idx < len(binary_data):
                b = (b & 0xFE) | int(binary_data[data_idx])
                data_idx += 1
            new_pixels.append((r, g, b))
        else:
            new_pixels.append(pixel)
    
    stego_image = Image.new(image.mode, image.size)
    stego_image.putdata(new_pixels)
    return stego_image


def decode_image(image: Image.Image) -> str:
    """Decode data from image using LSB steganography"""
    pixels = list(image.getdata())
    binary_data = ''
    
    for pixel in pixels:
        r, g, b = pixel[:3]
        binary_data += str(r & 1)
        binary_data += str(g & 1)
        binary_data += str(b & 1)
    
    # Find delimiter
    delimiter = '1111111111111110'
    end_idx = binary_data.find(delimiter)
    if end_idx == -1:
        raise ValueError("No valid data found in image")
    
    binary_data = binary_data[:end_idx]
    
    # Convert binary to string
    chars = []
    for i in range(0, len(binary_data), 8):
        byte = binary_data[i:i+8]
        if len(byte) == 8:
            chars.append(chr(int(byte, 2)))
    
    return ''.join(chars)


@router.post("/encode/")
async def encrypt_image(
    file: UploadFile = File(...),
    message: str = Form(...),
    aes_key_b64: str = Form(...)
):
    """Encrypt message and encode into image using steganography"""
    try:
        key_bytes = base64.b64decode(aes_key_b64)
        image = Image.open(file.file).convert("RGB")
        
        # Encrypt the message
        full_msg = (headerText + message).encode()
        cipher_text = encrypt_bytes(key_bytes, full_msg)
        
        # Check if message fits in image
        stego_data = headerText + cipher_text
        if len(stego_data) * 8 * 3 > image.width * image.height * 3:
            raise HTTPException(400, "Message too long for image size")
        
        # Encode into image
        stego = encode_image(image, stego_data)
        
        # Return as PNG
        buffer = BytesIO()
        stego.save(buffer, "PNG")
        buffer.seek(0)
        
        return StreamingResponse(
            buffer, 
            media_type="image/png",
            headers={"Content-Disposition": "attachment; filename=stego.png"}
        )
    except Exception as e:
        raise HTTPException(500, f"Encryption failed: {str(e)}")


@router.post("/decode/")
async def decrypt_image(
    file: UploadFile = File(...),
    aes_key_b64: str = Form(...)
):
    """Decode and decrypt message from steganographic image"""
    try:
        key_bytes = base64.b64decode(aes_key_b64)
        image = Image.open(file.file).convert("RGB")
        
        # Decode from image
        cipher_text = decode_image(image)
        
        # Verify header
        if not cipher_text.startswith(headerText):
            raise HTTPException(400, "Invalid header - not a valid encrypted image")
        
        # Decrypt
        b64_cipher = cipher_text[len(headerText):]
        plaintext = decrypt_bytes(key_bytes, b64_cipher)
        
        # Remove header from decrypted text
        text = plaintext.decode()[len(headerText):]
        
        return {"decoded_text": text}
    except Exception as e:
        raise HTTPException(500, f"Decryption failed: {str(e)}")


app.include_router(router, prefix="/img_text")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)