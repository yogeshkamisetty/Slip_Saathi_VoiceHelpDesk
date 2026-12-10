package com.slipsaathi.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.regex.Pattern;

public final class BankSecurityUtils {
  private static final SecureRandom SECURE_RANDOM = new SecureRandom();
  private static final Pattern LONG_DIGITS = Pattern.compile("\\d(?:[ -]*\\d){5,}");

  private BankSecurityUtils() {}

  public static String redactLongDigitRuns(String input) {
    if (input == null) return null;
    return LONG_DIGITS.matcher(input).replaceAll("XXXX");
  }

  public static String maskAccount(String accountNumber) {
    if (accountNumber == null) return "";
    String clean = accountNumber.replaceAll("\\s+", "");
    if (clean.length() <= 4) return clean;
    return "XXXX XXXX " + clean.substring(clean.length() - 4);
  }

  public static String maskMobile(String mobile) {
    if (mobile == null) return "";
    String digits = normalizeMobile(mobile);
    if (digits.length() <= 4) return digits;
    return "X".repeat(digits.length() - 4) + digits.substring(digits.length() - 4);
  }

  public static String maskHolderName(String name) {
    if (name == null || name.isBlank()) return "";
    String[] parts = name.trim().split("\\s+");
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < parts.length; i++) {
      if (i > 0) sb.append(' ');
      String p = parts[i];
      if (p.length() <= 2) {
        sb.append(p.charAt(0)).append('*');
      } else {
        sb.append(p.charAt(0)).append("*".repeat(p.length() - 2)).append(p.charAt(p.length() - 1));
      }
    }
    return sb.toString();
  }

  public static String normalizeDigits(String value) {
    return value == null ? "" : value.replaceAll("\\D", "");
  }

  public static String normalizeMobile(String mobile) {
    String digits = normalizeDigits(mobile);
    if (digits.length() == 12 && digits.startsWith("91")) {
      return digits.substring(2);
    }
    if (digits.length() == 11 && digits.startsWith("0")) {
      return digits.substring(1);
    }
    return digits;
  }

  public static String generateOtp6Digits() {
    int num = SECURE_RANDOM.nextInt(1_000_000);
    return String.format("%06d", num);
  }

  public static String generateRandomHex(int numBytes) {
    byte[] buf = new byte[numBytes];
    SECURE_RANDOM.nextBytes(buf);
    return HexFormat.of().formatHex(buf);
  }

  public static String sha256Hex(String salt, String rawValue) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      digest.update((salt + ":" + rawValue).getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest.digest());
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 unavailable", e);
    }
  }

  public static boolean constantTimeEquals(String a, String b) {
    if (a == null || b == null) return false;
    return MessageDigest.isEqual(
        a.getBytes(StandardCharsets.UTF_8),
        b.getBytes(StandardCharsets.UTF_8));
  }
}
