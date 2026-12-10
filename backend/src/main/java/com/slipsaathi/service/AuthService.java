package com.slipsaathi.service;

import com.slipsaathi.config.AppProperties;
import com.slipsaathi.domain.StaffUser;
import com.slipsaathi.dto.AuthDtos.LoginRequest;
import com.slipsaathi.dto.AuthDtos.StaffSessionResponse;
import com.slipsaathi.exception.ApiException;
import com.slipsaathi.repository.StaffUserRepository;
import com.slipsaathi.security.JwtService;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
  private final StaffUserRepository staffRepo;
  private final PasswordEncoder passwordEncoder;
  private final JwtService jwtService;
  private final AuditService auditService;
  private final AppProperties properties;

  public AuthService(
      StaffUserRepository staffRepo,
      PasswordEncoder passwordEncoder,
      JwtService jwtService,
      AuditService auditService,
      AppProperties properties) {
    this.staffRepo = staffRepo;
    this.passwordEncoder = passwordEncoder;
    this.jwtService = jwtService;
    this.auditService = auditService;
    this.properties = properties;
  }

  public record AuthResult(StaffSessionResponse session, String jwt) {}

  @Transactional(noRollbackFor = ApiException.class)
  public AuthResult authenticate(LoginRequest req) {
    String username = req.username().trim();
    StaffUser user = staffRepo.findByUsername(username)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Invalid username or password."));

    if (!user.isActive()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_DISABLED", "This staff account is deactivated.");
    }

    Instant now = Instant.now();
    if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(now)) {
      throw new ApiException(HttpStatus.LOCKED, "ACCOUNT_LOCKED", "Too many failed attempts. Please try again later.");
    }

    if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
      int attempts = user.getFailedAttempts() + 1;
      user.setFailedAttempts(attempts);
      if (attempts >= properties.security().maxFailedLogins()) {
        user.setLockedUntil(now.plus(properties.security().lockoutMinutes(), ChronoUnit.MINUTES));
      }
      staffRepo.save(user);
      auditService.log(username, user.getRole().name(), "LOGIN_FAILED", "STAFF", username, "Failed attempts=" + attempts);
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Invalid username or password.");
    }

    user.setFailedAttempts(0);
    user.setLockedUntil(null);
    staffRepo.save(user);

    String jwt = jwtService.issueToken(user.getUsername(), user.getRole(), user.getZoneCode(), user.getFullName());
    auditService.log(user.getUsername(), user.getRole().name(), "LOGIN_SUCCESS", "STAFF", user.getUsername(), "Zone=" + user.getZoneCode());

    return new AuthResult(
        new StaffSessionResponse(user.getUsername(), user.getFullName(), user.getRole(), user.getZoneCode()),
        jwt);
  }
}
