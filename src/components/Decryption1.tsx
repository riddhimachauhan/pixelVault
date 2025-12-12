"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";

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

export function Decryption1() {
  const [file, setFile] = useState<File | null>(null);
  const [p, setP] = useState<bigint | null>(null);
  const [g, setG] = useState<bigint | null>(null);

  const [privateKey, setPrivateKey] = useState<bigint | null>(null);
  const [publicKey, setPublicKey] = useState("");
  const [senderPubKey, setSenderPubKey] = useState("");

  const [aesKeyB64, setAesKeyB64] = useState("");
  const [decoded, setDecoded] = useState("");
  const [isDecrypting, setIsDecrypting] = useState(false);

  // Fetch DH parameters on mount
  useEffect(() => {
    (async () => {
      try {
        console.log("Fetching DH parameters from backend...");
        const res = await fetch("http://localhost:8000/img_text/dh-params/");
        
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }
        
        const json = await res.json();
        console.log("DH parameters loaded successfully");
        setP(BigInt(json.p));
        setG(BigInt(json.g));
      } catch (error) {
        console.error("Failed to fetch DH parameters:", error);
        alert(`Failed to fetch DH parameters. Is the backend running on http://localhost:8000?\n\nError: ${error}`);
      }
    })();
  }, []);

  // Step 1: Generate your DH key pair
  const generateDHKeyPair = () => {
    try {
      console.log("Generating DH key pair...");
      if (p === null || g === null) {
        return alert("DH parameters not loaded yet. Wait a moment and try again.");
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
      setDecoded("");
      
      console.log("DH key pair generated successfully");
      console.log("Public key length:", pub.toString().length, "digits");
    } catch (error) {
      console.error("Error generating key pair:", error);
      alert("Failed to generate key pair: " + error);
    }
  };

  // Step 2: Compute shared AES key from sender's public key
  const computeSharedKey = async () => {
    try {
      console.log("Computing shared secret...");
      if (privateKey === null || p === null) {
        return alert("Generate your DH key pair first");
      }
      if (!senderPubKey.trim()) {
        return alert("Enter sender's public key");
      }
      
      const senderPub = BigInt(senderPubKey.trim());
      
      // Compute shared secret: senderPub^privateKey mod p
      const sharedSecret = modPow(senderPub, privateKey, p);
      console.log("Shared secret computed");

      // Hash the shared secret to derive AES-256 key
      const secretHex = sharedSecret.toString(16).padStart(64, "0");
      const secretBytes = new Uint8Array(
        secretHex.match(/.{2}/g)!.map((b) => parseInt(b, 16))
      );

      const hashBuffer = await window.crypto.subtle.digest("SHA-256", secretBytes);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const b64 = btoa(String.fromCharCode(...hashArray));
      
      setAesKeyB64(b64);
      console.log("AES key derived (base64):", b64);
      alert("AES key computed successfully!");
    } catch (error) {
      console.error("Error computing shared key:", error);
      alert("Invalid public key format: " + error);
    }
  };

  // Step 3: Decrypt and extract message from image
  const handleDecrypt = async () => {
    console.log("=== DECRYPT BUTTON CLICKED ===");
    console.log("File:", file);
    console.log("AES Key:", aesKeyB64);
    
    if (!file) {
      alert("Select the encrypted image");
      return;
    }
    if (!aesKeyB64) {
      alert("Generate and compute shared AES key first");
      return;
    }

    setIsDecrypting(true);
    
    try {
      console.log("Starting decryption...");
      console.log("File name:", file.name);
      console.log("File size:", file.size, "bytes");
      
      const formData = new FormData();
      formData.append("file", file);
      formData.append("aes_key_b64", aesKeyB64);

      console.log("Sending request to backend...");
      const res = await fetch("http://localhost:8000/img_text/decode/", {
        method: "POST",
        body: formData,
      });
      
      console.log("Response status:", res.status);
      console.log("Response ok:", res.ok);
      
      if (!res.ok) {
        const errorText = await res.text();
        console.error("Error response:", errorText);
        let errorDetail = "Unknown error";
        try {
          const errorJson = JSON.parse(errorText);
          errorDetail = errorJson.detail || errorText;
        } catch {
          errorDetail = errorText;
        }
        alert(`Decryption failed: ${errorDetail}`);
        return;
      }
      
      const data = await res.json();
      console.log("Response data:", data);
      console.log("Decoded text:", data.decoded_text);
      
      if (data.decoded_text) {
        setDecoded(data.decoded_text);
        console.log("✅ SUCCESS! Decrypted message:", data.decoded_text);
        alert(`✅ Decryption successful!\n\nMessage: "${data.decoded_text}"`);
      } else {
        console.error("No decoded_text in response");
        alert("No decoded text in response");
      }
    } catch (error) {
      console.error("❌ Decryption error:", error);
      alert("Decryption failed: " + error);
    } finally {
      setIsDecrypting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <Card>
        <CardContent className="pt-6 space-y-4">
          <h2 className="text-2xl font-bold">Decrypt Hidden Message</h2>
          
          {/* Step 1: Generate Keys */}
          <div className="space-y-2">
            <h3 className="text-lg font-semibold">Step 1: Generate Your Keys</h3>
            <Button onClick={generateDHKeyPair} className="w-full">
              Generate DH Key Pair
            </Button>
            
            {publicKey && (
              <div className="space-y-2">
                <Label>Your Public Key (Share with sender)</Label>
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
              <Label>Sender's Public Key</Label>
              <Input 
                value={senderPubKey} 
                onChange={(e) => setSenderPubKey(e.target.value)}
                placeholder="Paste sender's public key here"
                className="font-mono text-xs"
              />
              <Button onClick={computeSharedKey} className="w-full">
                Compute Shared Secret
              </Button>
              
              {aesKeyB64 && (
                <div className="p-3 bg-green-50 border border-green-200 rounded text-green-800">
                  ✓ Shared AES key generated! You can now decrypt.
                  <div className="text-xs mt-1 break-all">Key: {aesKeyB64.substring(0, 32)}...</div>
                </div>
              )}
            </div>
          )}

          {/* Step 3: Decrypt */}
          {aesKeyB64 && (
            <div className="space-y-2">
              <h3 className="text-lg font-semibold">Step 3: Decrypt Message</h3>
              
              <div className="space-y-2">
                <Label>Encrypted Image (PNG)</Label>
                <Input 
                  type="file" 
                  accept="image/*" 
                  onChange={(e) => {
                    const selectedFile = e.target.files?.[0] ?? null;
                    setFile(selectedFile);
                    console.log("File selected:", selectedFile?.name);
                  }}
                />
                {file && (
                  <div className="text-sm text-gray-600">
                    Selected: {file.name} ({Math.round(file.size / 1024)} KB)
                  </div>
                )}
              </div>

              <Button 
                onClick={handleDecrypt} 
                className="w-full"
                disabled={isDecrypting}
              >
                {isDecrypting ? "Decrypting..." : "Decrypt & Extract Message"}
              </Button>
              
              {decoded && (
                <div className="mt-4 p-4 bg-green-50 border-2 border-green-400 rounded-lg">
                  <Label className="text-green-800 font-semibold text-lg">✅ Decrypted Message:</Label>
                  <p className="mt-2 text-green-900 break-words text-lg font-medium">{decoded}</p>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}