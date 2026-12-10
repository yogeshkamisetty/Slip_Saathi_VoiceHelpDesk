package com.slipsaathi.security;

import com.slipsaathi.config.AppProperties;
import com.slipsaathi.domain.StaffRole;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import javax.crypto.SecretKey;
import org.springframework.stereotype.Service;

@Service
public class JwtService {
  private final SecretKey signingKey;
  private final long expirationSeconds;

  public JwtService(AppProperties properties) {
    String raw = properties.security().jwtSecret();
    if (raw == null || raw.length() < 32) {
      throw new IllegalStateException("app.security.jwt-secret must be at least 32 characters");
    }
    this.signingKey = Keys.hmacShaKeyFor(raw.getBytes(StandardCharsets.UTF_8));
    this.expirationSeconds = properties.security().jwtExpirationMinutes() * 60L;
  }

  public String issueToken(String username, StaffRole role, String zoneCode, String fullName) {
    Instant now = Instant.now();
    return Jwts.builder()
        .subject(username)
        .claim("role", role.name())
        .claim("zone", zoneCode)
        .claim("name", fullName)
        .issuedAt(Date.from(now))
        .expiration(Date.from(now.plusSeconds(expirationSeconds)))
        .signWith(signingKey)
        .compact();
  }

  public Claims parseAndVerify(String token) {
    return Jwts.parser()
        .verifyWith(signingKey)
        .build()
        .parseSignedClaims(token)
        .getPayload();
  }

  public long getExpirationSeconds() {
    return expirationSeconds;
  }
}
