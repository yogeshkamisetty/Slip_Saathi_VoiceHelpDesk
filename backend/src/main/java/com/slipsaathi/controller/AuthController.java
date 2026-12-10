package com.slipsaathi.controller;

import com.slipsaathi.config.AppProperties;
import com.slipsaathi.dto.AuthDtos.LoginRequest;
import com.slipsaathi.dto.AuthDtos.StaffSessionResponse;
import com.slipsaathi.security.JwtAuthFilter;
import com.slipsaathi.security.JwtService;
import com.slipsaathi.security.StaffPrincipal;
import com.slipsaathi.service.AuthService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
  private final AuthService authService;
  private final JwtService jwtService;
  private final AppProperties properties;

  public AuthController(AuthService authService, JwtService jwtService, AppProperties properties) {
    this.authService = authService;
    this.jwtService = jwtService;
    this.properties = properties;
  }

  @PostMapping("/login")
  public ResponseEntity<StaffSessionResponse> login(
      @Valid @RequestBody LoginRequest request,
      HttpServletResponse response) {
    AuthService.AuthResult result = authService.authenticate(request);

    ResponseCookie cookie = ResponseCookie.from(JwtAuthFilter.SESSION_COOKIE, result.jwt())
        .httpOnly(true)
        .secure(properties.security().cookieSecure())
        .path("/")
        .maxAge(jwtService.getExpirationSeconds())
        .sameSite("Lax")
        .build();

    response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    return ResponseEntity.ok(result.session());
  }

  @PostMapping("/logout")
  public ResponseEntity<Void> logout(HttpServletResponse response) {
    ResponseCookie cookie = ResponseCookie.from(JwtAuthFilter.SESSION_COOKIE, "")
        .httpOnly(true)
        .secure(properties.security().cookieSecure())
        .path("/")
        .maxAge(0)
        .sameSite("Lax")
        .build();
    response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/me")
  public ResponseEntity<StaffSessionResponse> currentSession(
      @AuthenticationPrincipal StaffPrincipal principal,
      HttpServletResponse response) {
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    if (principal == null) {
      return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
    }
    return ResponseEntity.ok(new StaffSessionResponse(
        principal.username(), principal.fullName(), principal.role(), principal.zoneCode()));
  }
}
