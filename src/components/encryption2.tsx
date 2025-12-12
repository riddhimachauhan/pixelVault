"use client";

import React, { useState, useEffect } from "react";
import { saveAs } from "file-saver";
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

export function Encryption1() {
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverFileName, setCoverFileName] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);

  const [p, setP] = useState<bigint | null>(null);
  const [g, setG] = useState<bigint | null>(null);
  const [privateKey, setPrivateKey] = useState<bigint | null>(null);
  const [publicKey, setPublicKey] = useState("");
  const [recipientPubKey, setRecipientPubKey] = useState("");
  const [sharedSecretB64, setSharedSecretB64] = useState<string>("");
  const [encryptionDone, setEncryptionDone] = useState(false);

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
      setEncryptionDone(false);
      
      console.log("Key pair generated");
    } catch (error) {
      alert("Key generation failed: " + error);
    }
  };

  const computeSharedKey = async () => {
    try {
      if (privateKey === null || p === null) {
        return alert("Generate your key pair first");
      }
      if (!recipientPubKey.trim()) {
        return alert("Enter recipient's public key");
      }
      
      const recipientPub = BigInt(recipientPubKey.trim());
      const sharedSecret = modPow(recipientPub, privateKey, p);

      const secretHex = sharedSecret.toString(16).padStart(64, "0");
      const secretBytes = new Uint8Array(
        secretHex.match(/.{2}/g)!.map((b) => parseInt(b, 16))
      );

      const hashBuffer = await window.crypto.subtle.digest("SHA-256", secretBytes);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const b64 = btoa(String.fromCharCode(...hashArray));
      
      setSharedSecretB64(b64);
      console.log("Shared secret computed");
      alert("Shared secret computed successfully!");
    } catch (error) {
      alert("Invalid public key: " + error);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setCoverFile(file || null);
    setCoverFileName(file ? file.name : null);
  };

  const handleEncrypt = async () => {
    if (!coverFile || !text) {
      alert("Please select audio and enter text");
      return;
    }
    if (!sharedSecretB64) {
      alert("Compute shared secret first");
      return;
    }

    setLoading(true);

    try {
      const formData = new FormData();
      formData.append("audio_file", coverFile);
      formData.append("text", text);
      formData.append("shared_secret_b64", sharedSecretB64);

      console.log("Encrypting audio...");
      const response = await fetch("http://localhost:8000/audio_txt/encode/", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Encryption failed");
      }

      const blob = await response.blob();
      const filename = `encrypted_audio.wav`;
      saveAs(blob, filename);

      setEncryptionDone(true);
      alert("✅ Audio encrypted successfully! Check downloads.");
    } catch (error) {
      console.error("Encryption failed:", error);
      alert("Encryption failed: " + error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-[100%] h-[100%] pt-2">
      <div className="flex w-[100%] mt-2 bg-[#24182a] p-3 rounded-xl border border-[#5f476b] text-[#9d83ab]">
        To encode a message into audio using AES encryption with Diffie-Hellman key exchange.
        <br />
        Your keys never leave your device - only public keys are exchanged!
      </div>

      <Card className="w-full max-w-md border-gray-700 bg-[#151423] mt-5 border-none shadow-sm">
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
                  Your Public Key (Share with recipient)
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
                Recipient's Public Key
              </Label>
              <Input
                value={recipientPubKey}
                onChange={(e) => setRecipientPubKey(e.target.value)}
                placeholder="Paste recipient's public key"
                className="font-mono text-xs bg-transparent text-white border-gray-700"
              />
              <Button onClick={computeSharedKey} className="w-full bg-[#9d83ab]">
                Compute Shared Secret
              </Button>
              
              {sharedSecretB64 && (
                <div className="p-3 bg-green-900/30 border border-green-600 rounded text-green-400">
                  ✓ Shared secret generated! Ready to encrypt.
                </div>
              )}
            </div>
          )}

          {/* Step 3: Encrypt */}
          {sharedSecretB64 && (
            <>
              <div className="space-y-2">
                <h3 className="text-lg font-semibold text-[#9d83ab]">Step 3: Encrypt Audio</h3>
                <Label className="text-sm font-medium text-[#9d83ab]">
                  Sensitive Text
                </Label>
                <Input
                  type="text"
                  placeholder="Enter your secret message"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="w-full border-gray-700 rounded-lg bg-transparent border p-3 text-white placeholder-gray-500"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium text-[#9d83ab]">
                  Cover Audio (.wav)
                </Label>
                <div className="flex items-center gap-2">
                  <input
                    id="cover"
                    type="file"
                    className="sr-only"
                    onChange={handleFileChange}
                    accept="audio/*"
                  />
                  <Button
                    variant="ghost"
                    className="w-full border justify-start items-center text-gray-500 hover:bg-gray-700 py-6 border-gray-700"
                    onClick={() => document.getElementById("cover")?.click()}
                  >
                    <Upload className="mr-2 h-4 w-4" />
                    {coverFileName || "Choose File"}
                  </Button>
                </div>
              </div>

              <Button
                onClick={handleEncrypt}
                className="w-full bg-[#9d83ab]"
                disabled={loading}
              >
                {loading ? "Encrypting..." : "Encrypt & Download"}
              </Button>

              {encryptionDone && (
                <div className="p-3 bg-green-900/30 border border-green-600 rounded text-green-400">
                  ✓ Audio encrypted! Send it to your recipient.
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}