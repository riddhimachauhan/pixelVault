"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";

// Helper modular exponentiation for DH
function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }
  return result;
}

export function Encryption1() {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [p, setP] = useState<bigint | null>(null);
  const [g, setG] = useState<bigint | null>(null);

  const [privateKey, setPrivateKey] = useState<bigint | null>(null);
  const [publicKey, setPublicKey] = useState("");
  const [recipientPubKey, setRecipientPubKey] = useState("");
  const [aesKeyB64, setAesKeyB64] = useState<string>("");
  const [encryptionDone, setEncryptionDone] = useState(false);

  // Fetch DH parameters on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("http://localhost:8000/img_text/dh-params/");
        const json = await res.json();
        setP(BigInt(json.p));
        setG(BigInt(json.g));
      } catch (error) {
        alert("Failed to fetch DH parameters. Is the server running?");
      }
    })();
  }, []);

  // Step 1: Generate your DH key pair
  const generateDHKeyPair = () => {
    if (p === null || g === null) {
      return alert("DH parameters not loaded yet");
    }
    
    // Generate random 256-bit private key
    const privArray = window.crypto.getRandomValues(new Uint8Array(32));
    const privHex = Array.from(privArray)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const priv = BigInt("0x" + privHex);
    
    // Compute public key: g^priv mod p
    const pub = modPow(g, priv, p);
    
    setPrivateKey(priv);
    setPublicKey(pub.toString());
    setAesKeyB64("");
    setEncryptionDone(false);
  };

  // Step 2: Compute shared AES key from recipient's public key
  const computeSharedKey = async () => {
    if (privateKey === null || p === null) {
      return alert("Generate your DH key pair first");
    }
    if (!recipientPubKey.trim()) {
      return alert("Enter recipient's public key");
    }
    
    try {
      const recipientPub = BigInt(recipientPubKey.trim());
      
      // Compute shared secret: recipientPub^privateKey mod p
      const sharedSecret = modPow(recipientPub, privateKey, p);

      // Hash the shared secret to derive AES-256 key
      const secretHex = sharedSecret.toString(16).padStart(64, "0");
      const secretBytes = new Uint8Array(
        secretHex.match(/.{2}/g)!.map((b) => parseInt(b, 16))
      );

      const hashBuffer = await window.crypto.subtle.digest("SHA-256", secretBytes);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const b64 = btoa(String.fromCharCode(...hashArray));
      
      setAesKeyB64(b64);
      alert("AES key computed successfully!");
    } catch (error) {
      alert("Invalid public key format");
    }
  };

  // Step 3: Encrypt and encode message into image
  const handleEncrypt = async () => {
    if (!file) return alert("Select a cover image");
    if (!text.trim()) return alert("Enter text to encrypt");
    if (!aesKeyB64) return alert("Generate and compute shared AES key first");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("message", text);
      formData.append("aes_key_b64", aesKeyB64);

      const response = await fetch("http://localhost:8000/img_text/encode/", {
        method: "POST",
        body: formData,
      });
      
      if (!response.ok) {
        const error = await response.json();
        return alert(`Encryption failed: ${error.detail}`);
      }

      // Download encrypted image
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${file.name.split(".")[0]}-encrypted.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      
      setEncryptionDone(true);
      alert("Image encrypted successfully! Check your downloads.");
    } catch (error) {
      alert("Encryption failed: " + error);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <Card>
        <CardContent className="pt-6 space-y-4">
          <h2 className="text-2xl font-bold">Encrypt & Hide Message</h2>
          
          {/* Step 1: Generate Keys */}
          <div className="space-y-2">
            <h3 className="text-lg font-semibold">Step 1: Generate Your Keys</h3>
            <Button onClick={generateDHKeyPair} className="w-full">
              Generate DH Key Pair
            </Button>
            
            {publicKey && (
              <div className="space-y-2">
                <Label>Your Public Key (Share with recipient)</Label>
                <Input readOnly value={publicKey} className="font-mono text-xs" />
                <Button 
                  size="sm" 
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(publicKey);
                    alert("Public key copied!");
                  }}
                >
                  Copy Public Key
                </Button>
              </div>
            )}
          </div>

          {/* Step 2: Exchange Keys */}
          {publicKey && (
            <div className="space-y-2">
              <h3 className="text-lg font-semibold">Step 2: Exchange Keys</h3>
              <Label>Recipient's Public Key</Label>
              <Input 
                value={recipientPubKey} 
                onChange={(e) => setRecipientPubKey(e.target.value)}
                placeholder="Paste recipient's public key here"
                className="font-mono text-xs"
              />
              <Button onClick={computeSharedKey} className="w-full">
                Compute Shared Secret
              </Button>
              
              {aesKeyB64 && (
                <Alert>
                  <AlertDescription>
                    ✓ Shared AES key generated! You can now encrypt.
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          {/* Step 3: Encrypt */}
          {aesKeyB64 && (
            <div className="space-y-2">
              <h3 className="text-lg font-semibold">Step 3: Encrypt Message</h3>
              
              <div className="space-y-2">
                <Label>Secret Message</Label>
                <Input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Enter your secret message"
                />
              </div>

              <div className="space-y-2">
                <Label>Cover Image (PNG/JPG)</Label>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </div>

              <Button onClick={handleEncrypt} className="w-full">
                Encrypt & Download Image
              </Button>
              
              {encryptionDone && (
                <Alert>
                  <AlertDescription>
                    ✓ Encryption complete! Send the encrypted image to your recipient.
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}