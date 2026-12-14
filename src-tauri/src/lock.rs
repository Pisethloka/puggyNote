use std::fmt::Write as _;

const PBKDF2_ITERATIONS: u32 = 100_000;
const KEY_LEN: usize = 32;
const PREFIX: &str = "pbkdf2_sha256";

const SHA256_K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

fn sha256(data: &[u8]) -> [u8; 32] {
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(data.len() + 72);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while padded.len() % 64 != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(SHA256_K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = [0u8; 32];
    for (idx, word) in h.iter().enumerate() {
        out[idx * 4..idx * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

fn hmac_sha256(key: &[u8], data: &[u8]) -> [u8; 32] {
    let mut k_pad = [0u8; 64];
    if key.len() > 64 {
        let hashed = sha256(key);
        k_pad[..32].copy_from_slice(&hashed);
    } else {
        k_pad[..key.len()].copy_from_slice(key);
    }

    let mut i_key_pad = [0x36u8; 64];
    let mut o_key_pad = [0x5cu8; 64];
    for i in 0..64 {
        i_key_pad[i] ^= k_pad[i];
        o_key_pad[i] ^= k_pad[i];
    }

    let mut inner = Vec::with_capacity(64 + data.len());
    inner.extend_from_slice(&i_key_pad);
    inner.extend_from_slice(data);
    let inner_hash = sha256(&inner);

    let mut outer = [0u8; 96];
    outer[..64].copy_from_slice(&o_key_pad);
    outer[64..].copy_from_slice(&inner_hash);
    sha256(&outer)
}

fn pbkdf2_hmac_sha256(password: &[u8], salt: &[u8], iterations: u32) -> [u8; KEY_LEN] {
    let mut init_msg = Vec::with_capacity(salt.len() + 4);
    init_msg.extend_from_slice(salt);
    init_msg.extend_from_slice(&1u32.to_be_bytes());

    let mut u = hmac_sha256(password, &init_msg);
    let mut acc = u;

    for _ in 1..iterations {
        u = hmac_sha256(password, &u);
        for i in 0..KEY_LEN {
            acc[i] ^= u[i];
        }
    }
    acc
}

fn bytes_to_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        let _ = write!(out, "{b:02x}");
    }
    out
}

fn hex_to_bytes(hex: &str) -> Option<Vec<u8>> {
    if hex.len() % 2 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(hex.len() / 2);
    let bytes = hex.as_bytes();
    for i in (0..bytes.len()).step_by(2) {
        let hi = (bytes[i] as char).to_digit(16)?;
        let lo = (bytes[i + 1] as char).to_digit(16)?;
        out.push(((hi << 4) | lo) as u8);
    }
    Some(out)
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn validate_passcode_input(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.chars().count() < 4 {
        return Err("Passcode must be at least 4 characters.".to_string());
    }
    if trimmed.chars().count() > 64 {
        return Err("Passcode must be 64 characters or fewer.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn hash_passcode(raw_passcode: &str) -> Result<String, String> {
    let clean = validate_passcode_input(raw_passcode)?;
    let salt = *uuid::Uuid::new_v4().as_bytes();
    let dk = pbkdf2_hmac_sha256(clean.as_bytes(), &salt, PBKDF2_ITERATIONS);
    Ok(format!(
        "{PREFIX}${PBKDF2_ITERATIONS}${}${}",
        bytes_to_hex(&salt),
        bytes_to_hex(&dk)
    ))
}

pub fn verify_passcode(raw_passcode: &str, stored_hash: &str) -> bool {
    let trimmed = raw_passcode.trim();
    if trimmed.is_empty() || stored_hash.is_empty() {
        return false;
    }

    let parts: Vec<&str> = stored_hash.split('$').collect();
    if parts.len() != 4 || parts[0] != PREFIX {
        return false;
    }

    let Ok(iterations) = parts[1].parse::<u32>() else {
        return false;
    };
    if !(10_000..=2_000_000).contains(&iterations) {
        return false;
    }

    if parts[2].len() != 32 || parts[3].len() != 64 {
        return false;
    }

    let Some(salt) = hex_to_bytes(parts[2]) else {
        return false;
    };
    let Some(expected) = hex_to_bytes(parts[3]) else {
        return false;
    };
    if salt.len() != 16 || expected.len() != KEY_LEN {
        return false;
    }

    let derived = pbkdf2_hmac_sha256(trimmed.as_bytes(), &salt, iterations);
    constant_time_eq(&derived, &expected)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_node_pbkdf2_test_vector() {
        let vector = "pbkdf2_sha256$100000$00112233445566778899aabbccddeeff$d7eb973c765dbd5bc56c68688684a18d9d1dfb52c4fbb44d128851477cf7246b";
        assert!(verify_passcode("1234", vector));
        assert!(!verify_passcode("9999", vector));
        assert!(!verify_passcode("", vector));
    }

    #[test]
    fn hash_and_verify_round_trip() {
        assert!(validate_passcode_input("123").is_err());
        let hashed = hash_passcode("study-pin").expect("hash succeeds");
        assert!(hashed.starts_with("pbkdf2_sha256$100000$"));
        assert!(verify_passcode("study-pin", &hashed));
        assert!(!verify_passcode("wrong-pin", &hashed));
    }
}
