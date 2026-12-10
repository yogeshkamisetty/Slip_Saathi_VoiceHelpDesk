package com.slipsaathi.security;

import com.slipsaathi.domain.StaffUser;
import com.slipsaathi.repository.StaffUserRepository;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class JwtAuthFilter extends OncePerRequestFilter {
  public static final String SESSION_COOKIE = "SLIP_SAATHI_SESSION";

  private final JwtService jwtService;
  private final StaffUserRepository staffRepo;

  public JwtAuthFilter(JwtService jwtService, StaffUserRepository staffRepo) {
    this.jwtService = jwtService;
    this.staffRepo = staffRepo;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request,
      HttpServletResponse response,
      FilterChain filterChain) throws ServletException, IOException {
    String token = extractToken(request);
    if (token != null && SecurityContextHolder.getContext().getAuthentication() == null) {
      try {
        Claims claims = jwtService.parseAndVerify(token);
        String username = claims.getSubject();
        StaffUser user = staffRepo.findByUsername(username).orElse(null);
        if (user != null && user.isActive()) {
          StaffPrincipal principal = new StaffPrincipal(
              user.getUsername(), user.getRole(), user.getZoneCode(), user.getFullName());
          UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
              principal, null, principal.getAuthorities());
          SecurityContextHolder.getContext().setAuthentication(auth);
        }
      } catch (Exception ignored) {
        // Invalid or expired JWT -> proceed unauthenticated
      }
    }
    filterChain.doFilter(request, response);
  }

  private String extractToken(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies != null) {
      for (Cookie c : cookies) {
        if (SESSION_COOKIE.equals(c.getName()) && c.getValue() != null && !c.getValue().isBlank()) {
          return c.getValue();
        }
      }
    }
    String authHeader = request.getHeader("Authorization");
    if (authHeader != null && authHeader.startsWith("Bearer ")) {
      return authHeader.substring(7).trim();
    }
    return null;
  }
}
