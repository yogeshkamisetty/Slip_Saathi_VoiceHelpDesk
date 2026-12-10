package com.slipsaathi.dto;

import com.slipsaathi.domain.StaffRole;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;

public final class StaffDtos {
  private StaffDtos() {}

  public record TicketViewDto(
      String id,
      String token,
      String branchCode,
      String zoneCode,
      String type,
      String priority,
      String helpCategory,
      String message,
      String maskedAccount,
      String name,
      BigDecimal amount,
      String fdTenure,
      String lang,
      String createdAt,
      String status,
      boolean otpVerified,
      String handledBy
  ) {}

  public record AccountApplicationDto(
      Long id,
      String bankCode,
      String maskedAccount,
      String maskedMobile,
      String holderName,
      String accountType,
      String kycIdType,
      String kycIdLast4,
      String address,
      BigDecimal balance,
      String status,
      String kycStatus,
      String verifiedBy,
      Instant createdAt
  ) {}

  public record VerifyKycRequest(
      boolean approve,
      @Size(max = 250) String remarks
  ) {}

  public record ApproveTicketRequest(
      boolean approve,
      @Size(max = 250) String remarks
  ) {}

  public record StaffUserViewDto(
      Long id,
      String username,
      String fullName,
      StaffRole role,
      String zoneCode,
      boolean active,
      int failedAttempts,
      Instant lockedUntil
  ) {}

  public record CreateStaffRequest(
      @NotBlank @Pattern(regexp = "^[a-zA-Z0-9._-]{3,40}$") String username,
      @NotBlank @Size(min = 8, max = 64) String password,
      @NotBlank @Size(min = 2, max = 120) String fullName,
      StaffRole role,
      @NotBlank @Pattern(regexp = "^(ALL|OFFICE_1|OFFICE_2)$") String zoneCode
  ) {}

  public record SmsNotificationDto(
      Long id,
      String maskedMobile,
      String category,
      String message,
      String deliveryStatus,
      Instant createdAt
  ) {}

  public record AuditLogDto(
      Long id,
      String actorUsername,
      String actorRole,
      String action,
      String targetType,
      String targetId,
      String details,
      Instant createdAt
  ) {}

  public record LedgerEntryDto(
      Long id,
      Long accountId,
      String entryType,
      BigDecimal amount,
      BigDecimal balanceBefore,
      BigDecimal balanceAfter,
      String description,
      String performedBy,
      Instant createdAt
  ) {}
}
