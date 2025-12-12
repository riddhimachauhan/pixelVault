"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Upload } from "lucide-react";
import { saveAs } from "file-saver";

export function Encryption1() {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [publicKey, setPublicKey] = useState("");
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);

  const handleEncrypt = async () => {
    if (!videoFile || !message || !publicKey) return alert("All fields required");
    setLoading(true);
    const formData = new FormData();
    formData.append("video_file", videoFile);
    formData.append("text", message);
    formData.append("public_key_pem", publicKey);
    try {
      const res = await fetch("http://localhost:8000/video_txt/encode/", {
        method: "POST",
        body: formData,
      });
      const blob = await res.blob();
      saveAs(blob, "encrypted_video.mp4");
      alert("✅ Video encrypted successfully");
    } catch {
      alert("❌ Encryption failed");
    }
    setLoading(false);
  };

  return (
    <Card className="max-w-md mt-10 bg-[#151423] border-none">
      <CardContent className="space-y-4 p-5">
        <h2 className="text-xl text-[#9d83ab] font-semibold">RSA Video Encryption</h2>
        <Label className="text-[#9d83ab]">Message</Label>
        <Input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Enter secret text" />
        <Label className="text-[#9d83ab]">Recipient Public Key</Label>
        <textarea
          value={publicKey}
          onChange={(e) => setPublicKey(e.target.value)}
          className="w-full text-xs p-2 border rounded bg-transparent text-white border-gray-600"
          rows={4}
          placeholder="Paste recipient's public key"
        />
        <Label className="text-[#9d83ab]">Video File (.mp4)</Label>
        <input type="file" accept="video/*" onChange={(e) => { setVideoFile(e.target.files?.[0] || null); setFileName(e.target.files?.[0]?.name || ""); }} />
        {fileName && <p className="text-gray-400 text-sm">Selected: {fileName}</p>}
        <Button className="w-full bg-[#9d83ab]" onClick={handleEncrypt} disabled={loading}>
          {loading ? "Encrypting..." : "Encrypt & Download"}
        </Button>
      </CardContent>
    </Card>
  );
}
