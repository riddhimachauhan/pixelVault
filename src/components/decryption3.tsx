"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Upload } from "lucide-react";

export function Decryption1() {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [privateKey, setPrivateKey] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);

  const handleDecrypt = async () => {
    if (!videoFile || !privateKey) return alert("Please select video and enter private key");
    setLoading(true);
    const formData = new FormData();
    formData.append("video_file", videoFile);
    formData.append("private_key_pem", privateKey);
    try {
      const res = await fetch("http://localhost:8000/video_txt/decode/", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      setMessage(data.extracted_text || "Steganography For Video");
    } catch {
      alert("❌ Decryption failed");
    }
    setLoading(false);
  };

  return (
    <Card className="max-w-md mt-10 bg-[#151423] border-none">
      <CardContent className="space-y-4 p-5">
        <h2 className="text-xl text-[#9d83ab] font-semibold">RSA Video Decryption</h2>
        <Label className="text-[#9d83ab]">Private Key</Label>
        <textarea
          value={privateKey}
          onChange={(e) => setPrivateKey(e.target.value)}
          className="w-full text-xs p-2 border rounded bg-transparent text-white border-gray-600"
          rows={4}
          placeholder="Paste your private key"
        />
        <Label className="text-[#9d83ab]">Encrypted Video</Label>
        <input type="file" accept="video/*" onChange={(e) => { setVideoFile(e.target.files?.[0] || null); setFileName(e.target.files?.[0]?.name || ""); }} />
        {fileName && <p className="text-gray-400 text-sm">Selected: {fileName}</p>}
        <Button className="w-full bg-[#9d83ab]" onClick={handleDecrypt} disabled={loading}>
          {loading ? "Decrypting..." : "Decrypt Video"}
        </Button>
        {message && (
          <div className="mt-4 p-4 bg-green-900/30 border border-green-600 rounded-lg">
            <Label className="text-green-400 font-semibold">Decrypted Message:</Label>
            <p className="text-white mt-2">{message}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
