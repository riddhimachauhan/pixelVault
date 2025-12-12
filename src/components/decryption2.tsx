"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Upload } from "lucide-react";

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
  const [sensitiveFileName, setSensitiveFileName] = useState<string | null>(null);
  const [sensitiveFile, setSensitiveFile] = useState<File | null>(null);
  const [decryptedText, setDecryptedText] = useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);

  const [p, setP] = useState<bigint | null>(null);
  const [g, setG] = useState<bigint | null>(null);
  const [privateKey, setPrivateKey] = useState<bigint | null>(null);
  const [publicKey, setPublicKey] = useState("");
  const [senderPubKey, setSenderPubKey] = useState("");
  const [sharedSecretB64, setSharedSecretB64] = useState("");

  // Fetch DH parameters on mount
  useEffect(() => {
    (async () => {
      try {
        console.log("Fetching DH parameters...");
        const res = await fetch("http://localhost:8000/audio_txt/dh-params/");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        console.log("DH parameters loaded");
        setP(BigInt(json.p));
        setG(BigInt(json.g));
      } catch (error) {
        console.error("Failed to fetch DH parameters:", error);
        alert(`Backend not running?\n\nError: ${error}`);
      }
    })();
  }, []);

  const generateDHKeyPair = () => {
    try {
      console.log("Generating key pair...");
      if (p === null || g === null) {
        return alert("DH parameters not loaded yet");
      }
      
      const privArray = window.crypto.getRandomValues(new Uint8Array(32));
      const privHex = Array.from(privArray)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      const priv = BigInt("0x" + privHex);
      const pub = modPow(g, priv, p);
      
      setPrivateKey(priv);
      setPublicKey(pub.toString());
      setSharedSecretB64("");
      setDecryptedText(null);
      
      console.log("Key pair generated successfully");
    } catch (error) {
      console.error("Key generation error:", error);
      alert("Key generation failed: " + error);
    }
  };

  const computeSharedKey = async () => {
    try {
      console.log("Computing shared secret...");
      if (privateKey === null || p === null) {
        return alert("Generate your key pair first");
      }
      if (!senderPubKey.trim()) {
        return alert("Enter sender's public key");
      }
      
      const senderPub = BigInt(senderPubKey.trim());
      const sharedSecret = modPow(senderPub, privateKey, p);

      const secretHex = sharedSecret.toString(16).padStart(64, "0");
      const secretBytes = new Uint8Array(
        secretHex.match(/.{2}/g)!.map((b) => parseInt(b, 16))
      );

      const hashBuffer = await window.crypto.subtle.digest("SHA-256", secretBytes);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const b64 = btoa(String.fromCharCode(...hashArray));
      
      setSharedSecretB64(b64);
      console.log("Shared secret computed:", b64);
      alert("Shared secret computed successfully!");
    } catch (error) {
      console.error("Shared key error:", error);
      alert("Invalid public key: " + error);
    }
  };

  const handleFileChange = (
    event: React.ChangeEvent<HTMLInputElement>,
    setFileName: React.Dispatch<React.SetStateAction<string | null>>
  ) => {
    const file = event.target.files?.[0];
    setSensitiveFile(file || null);
    setFileName(file ? file.name : null);
    console.log("File selected:", file?.name);
  };

  const handleDecrypt = async () => {
    console.log("=== DECRYPT BUTTON CLICKED ===");
    console.log("File:", sensitiveFile);
    console.log("Shared secret:", sharedSecretB64);

    if (!sensitiveFile) {
      alert("Please select an encrypted audio file");
      return;
    }
    if (!sharedSecretB64) {
      alert("Generate and compute shared secret first");
      return;
    }

    setIsDecrypting(true);

    try {
      console.log("Starting decryption...");
      console.log("File name:", sensitiveFile.name);
      console.log("File size:", sensitiveFile.size, "bytes");

      const formData = new FormData();
      formData.append("audio_file", sensitiveFile);
      formData.append("shared_secret_b64", sharedSecretB64);

      console.log("Sending request to backend...");
      const response = await fetch("http://localhost:8000/audio_txt/decode/", {
        method: "POST",
        body: formData,
      });

      console.log("Response status:", response.status);
      console.log("Response ok:", response.ok);

      if (!response.ok) {
        const errorText = await response.text();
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

      const data = await response.json();
      console.log("Response data:", data);
      console.log("Extracted text:", data.extracted_text);

      if (data.extracted_text) {
        setDecryptedText(data.extracted_text);
        console.log("✅ SUCCESS! Decrypted message:", data.extracted_text);
        alert(`✅ Decryption successful!\n\nMessage: "${data.extracted_text}"`);
      } else {
        alert("No extracted text in response");
      }
    } catch (error) {
      console.error("❌ Decryption error:", error);
      alert("Decryption failed: " + error);
    } finally {
      setIsDecrypting(false);
    }
  };

  return (
    <div className="w-[100%] h-[100%] pt-2">
      <div className="flex max-w-[90%] mt-2 bg-[#24182a] p-3 rounded-xl border border-[#5f476b] text-[#9d83ab]">
        To decode a hidden message from audio using AES-256-GCM with Diffie-Hellman key exchange.
        <br />
        Exchange public keys with the sender, then decrypt the audio to reveal the message.
      </div>

      <Card className="w-full max-w-md mt-5 border-gray-700 bg-[#151423] border-none shadow-sm">
        <CardContent className="space-y-6 py-5">
          {/* Step 1: Generate Keys */}
          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-[#9d83ab]">Step 1: Generate Keys</h3>
            <Button onClick={generateDHKeyPair} className="w-full bg-[#9d83ab]">
              Generate DH Key Pair
            </Button>
            
            {publicKey && (
              <div className="space-y-2">
                <Label className="text-sm font-medium text-[#9d83ab]">
                  Your Public Key (Share with sender)
                </Label>
                <Input
                  readOnly
                  value={publicKey}
                  className="font-mono text-xs bg-transparent text-white border-gray-700"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="border-gray-700 text-[#9d83ab]"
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
              <h3 className="text-lg font-semibold text-[#9d83ab]">Step 2: Exchange Keys</h3>
              <Label className="text-sm font-medium text-[#9d83ab]">
                Sender's Public Key
              </Label>
              <Input
                value={senderPubKey}
                onChange={(e) => setSenderPubKey(e.target.value)}
                placeholder="Paste sender's public key"
                className="font-mono text-xs bg-transparent text-white border-gray-700"
              />
              <Button onClick={computeSharedKey} className="w-full bg-[#9d83ab]">
                Compute Shared Secret
              </Button>
              
              {sharedSecretB64 && (
                <div className="p-3 bg-green-900/30 border border-green-600 rounded text-green-400">
                  ✓ Shared secret generated! Ready to decrypt.
                  <div className="text-xs mt-1 break-all">
                    Key: {sharedSecretB64.substring(0, 32)}...
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 3: Decrypt */}
          {sharedSecretB64 && (
            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-[#9d83ab]">Step 3: Decrypt Audio</h3>
              <Label className="text-sm font-medium text-[#9d83ab]">
                Encrypted Audio (.wav)
              </Label>
              <div className="flex items-center gap-2">
                <input
                  id="sensitive"
                  type="file"
                  className="sr-only"
                  onChange={(e) => handleFileChange(e, setSensitiveFileName)}
                  accept="audio/*"
                />
                <Button
                  variant="ghost"
                  className="w-full border justify-start items-center text-gray-500 hover:bg-gray-700 py-6 border-gray-700"
                  onClick={() => document.getElementById("sensitive")?.click()}
                >
                  <Upload className="mr-2 h-4 w-4" />
                  {sensitiveFileName || "Choose File"}
                </Button>
              </div>
              {sensitiveFile && (
                <div className="text-sm text-gray-400">
                  Selected: {sensitiveFile.name} ({Math.round(sensitiveFile.size / 1024)} KB)
                </div>
              )}

              <Button
                className="w-full bg-[#9d83ab]"
                onClick={handleDecrypt}
                disabled={isDecrypting}
              >
                {isDecrypting ? "Decrypting..." : "Decrypt & Extract Message"}
              </Button>

              {decryptedText && (
                <div className="mt-4 p-4 bg-green-900/30 border-2 border-green-600 rounded-lg">
                  <Label className="text-green-400 font-semibold text-lg">
                    ✅ Decrypted Message:
                  </Label>
                  <p className="mt-2 text-white break-words text-lg font-medium">
                    {decryptedText}
                  </p>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}