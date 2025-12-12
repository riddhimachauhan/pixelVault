import { useState } from "react";

// Compute (base^exp) % mod using repeated squaring
function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = BigInt(1);
  base = base % mod;
  while (exp > BigInt(0)) {
    if ((exp & BigInt(1)) === BigInt(1)) {
      result = (result * base) % mod;
    }
    exp = exp >> BigInt(1);
    base = (base * base) % mod;
  }
  return result;
}

export function useDH() {
  const [aesKeyB64, setAesKeyB64] = useState<string | null>(null);

  async function generateKey() {
    const paramsRes = await fetch("http://localhost:8000/img_text/dh-params/");
    const { p, g, server_pub } = await paramsRes.json();

    // Generate client private integer
    const privBytes = window.crypto.getRandomValues(new Uint8Array(256));
    const privHex = Array.from(privBytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const clientPriv = BigInt("0x" + privHex);

    // Compute clientPub using modular exponentiation
    const clientPub = modPow(BigInt(g), clientPriv, BigInt(p));

    // Exchange clientPub for shared AES key
    const sharedRes = await fetch("http://localhost:8000/img_text/dh-shared/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_pub: clientPub.toString() }),
    });
    const { aes_key_b64 } = await sharedRes.json();
    setAesKeyB64(aes_key_b64);
  }

  return { aesKeyB64, generateKey };
}
