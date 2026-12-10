package com.slipsaathi.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Fixed-window token bucket rate limiter keyed by client IP + route bucket.
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {
  private record WindowCounter(long minuteEpoch, AtomicInteger count) {}

  private final Map<String, WindowCounter> counters = new ConcurrentHashMap<>();

  @Override
  protected void doFilterInternal(
      HttpServletRequest request,
      HttpServletResponse response,
      FilterChain filterChain) throws ServletException, IOException {
    String path = request.getRequestURI();
    if (!path.startsWith("/api/")) {
      filterChain.doFilter(request, response);
      return;
    }

    int limit = resolveLimit(path, request.getMethod());
    if (limit <= 0) {
      filterChain.doFilter(request, response);
      return;
    }

    String bucket = resolveBucket(path) + ":" + extractClientIp(request);
    long nowMinute = System.currentTimeMillis() / 60_000L;
    WindowCounter counter = counters.compute(bucket, (_k, existing) -> {
      if (existing == null || existing.minuteEpoch() != nowMinute) {
        return new WindowCounter(nowMinute, new AtomicInteger(0));
      }
      return existing;
    });

    if (counter.count().incrementAndGet() > limit) {
      response.setStatus(429);
      response.setContentType(MediaType.APPLICATION_JSON_VALUE);
      response.getWriter().write("{\"error\":\"BUSY\",\"message\":\"Too many requests. Please wait a minute.\"}");
      return;
    }

    filterChain.doFilter(request, response);
  }

  private int resolveLimit(String path, String method) {
    if ("/api/auth/login".equals(path) && "POST".equalsIgnoreCase(method)) return 15;
    if (path.startsWith("/api/otp/")) return 15;
    if ("/api/passbook".equals(path)) return 15;
    if ("/api/speak".equals(path)) return 40;
    if ("/api/kiosk/lookup".equals(path)) return 30;
    if ("/api/onboarding/register".equals(path)) return 15;
    return 180;
  }

  private String resolveBucket(String path) {
    if (path.startsWith("/api/auth/")) return "auth";
    if (path.startsWith("/api/otp/")) return "otp";
    if (path.equals("/api/passbook")) return "passbook";
    if (path.equals("/api/speak")) return "speak";
    if (path.startsWith("/api/kiosk/")) return "lookup";
    if (path.startsWith("/api/onboarding/")) return "onboarding";
    return "general";
  }

  private String extractClientIp(HttpServletRequest request) {
    String forwarded = request.getHeader("X-Forwarded-For");
    if (forwarded != null && !forwarded.isBlank()) {
      return forwarded.split(",")[0].trim();
    }
    return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
  }
}
