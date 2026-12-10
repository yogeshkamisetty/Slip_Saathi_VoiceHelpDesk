package com.slipsaathi.dto;

import com.slipsaathi.domain.StaffRole;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class AuthDtos {
  private AuthDtos() {}

  public record LoginRequest(
      @NotBlank @Size(max = 64) String username,
      @NotBlank @Size(min = 4, max = 128) String password
  ) {}

  public record StaffSessionResponse(
      String username,
      String fullName,
      StaffRole role,
      String zoneCode
  ) {}
}
