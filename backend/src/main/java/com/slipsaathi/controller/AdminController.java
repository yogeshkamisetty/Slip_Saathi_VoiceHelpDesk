package com.slipsaathi.controller;

import com.slipsaathi.domain.StaffUser;
import com.slipsaathi.dto.StaffDtos.*;
import com.slipsaathi.exception.ApiException;
import com.slipsaathi.repository.AuditLogRepository;
import com.slipsaathi.repository.StaffUserRepository;
import com.slipsaathi.security.StaffPrincipal;
import com.slipsaathi.service.AuditService;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {
  private final StaffUserRepository staffRepo;
  private final AuditLogRepository auditRepo;
  private final PasswordEncoder passwordEncoder;
  private final AuditService auditService;

  public AdminController(
      StaffUserRepository staffRepo,
      AuditLogRepository auditRepo,
      PasswordEncoder passwordEncoder,
      AuditService auditService) {
    this.staffRepo = staffRepo;
    this.auditRepo = auditRepo;
    this.passwordEncoder = passwordEncoder;
    this.auditService = auditService;
  }

  @GetMapping("/staff")
  public List<StaffUserViewDto> listStaff() {
    return staffRepo.findAllByOrderByIdAsc().stream()
        .map(u -> new StaffUserViewDto(
            u.getId(), u.getUsername(), u.getFullName(), u.getRole(),
            u.getZoneCode(), u.isActive(), u.getFailedAttempts(), u.getLockedUntil()))
        .toList();
  }

  @PostMapping("/staff")
  public ResponseEntity<StaffUserViewDto> createStaff(
      @Valid @RequestBody CreateStaffRequest req,
      @AuthenticationPrincipal StaffPrincipal admin) {
    if (staffRepo.findByUsername(req.username().trim()).isPresent()) {
      throw new ApiException(HttpStatus.CONFLICT, "DUPLICATE_USERNAME", "Username already exists.");
    }
    StaffUser user = new StaffUser();
    user.setUsername(req.username().trim());
    user.setPasswordHash(passwordEncoder.encode(req.password()));
    user.setFullName(req.fullName().trim());
    user.setRole(req.role());
    user.setZoneCode(req.zoneCode().trim());
    user.setActive(true);
    user.setFailedAttempts(0);
    user.setCreatedAt(Instant.now());

    StaffUser saved = staffRepo.save(user);
    auditService.log(admin.username(), admin.role().name(), "STAFF_CREATED", "STAFF", saved.getUsername(),
        "Role=" + saved.getRole() + ", Zone=" + saved.getZoneCode());

    return ResponseEntity.status(HttpStatus.CREATED).body(new StaffUserViewDto(
        saved.getId(), saved.getUsername(), saved.getFullName(), saved.getRole(),
        saved.getZoneCode(), saved.isActive(), saved.getFailedAttempts(), saved.getLockedUntil()));
  }

  @PatchMapping("/staff/{id}/toggle")
  public StaffUserViewDto toggleStaffActive(
      @PathVariable("id") Long id,
      @AuthenticationPrincipal StaffPrincipal admin) {
    StaffUser target = staffRepo.findById(id)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Staff account not found."));
    if (target.getUsername().equals(admin.username())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", "Manager cannot deactivate own account.");
    }
    target.setActive(!target.isActive());
    if (target.isActive()) {
      target.setFailedAttempts(0);
      target.setLockedUntil(null);
    }
    StaffUser saved = staffRepo.save(target);
    auditService.log(admin.username(), admin.role().name(), saved.isActive() ? "STAFF_ENABLED" : "STAFF_DISABLED",
        "STAFF", saved.getUsername(), null);

    return new StaffUserViewDto(
        saved.getId(), saved.getUsername(), saved.getFullName(), saved.getRole(),
        saved.getZoneCode(), saved.isActive(), saved.getFailedAttempts(), saved.getLockedUntil());
  }

  @GetMapping("/audit-logs")
  public List<AuditLogDto> getAuditLogs() {
    return auditRepo.findTop100ByOrderByCreatedAtDesc().stream()
        .map(a -> new AuditLogDto(
            a.getId(), a.getActorUsername(), a.getActorRole(), a.getAction(),
            a.getTargetType(), a.getTargetId(), a.getDetails(), a.getCreatedAt()))
        .toList();
  }
}
