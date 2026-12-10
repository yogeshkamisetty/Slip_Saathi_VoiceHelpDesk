package com.slipsaathi.security;

import com.slipsaathi.domain.StaffRole;
import java.util.Collection;
import java.util.List;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

public record StaffPrincipal(
    String username,
    StaffRole role,
    String zoneCode,
    String fullName
) implements UserDetails {

  @Override
  public Collection<? extends GrantedAuthority> getAuthorities() {
    return List.of(new SimpleGrantedAuthority("ROLE_" + role.name()));
  }

  @Override
  public String getPassword() { return ""; }

  @Override
  public String getUsername() { return username; }
}
