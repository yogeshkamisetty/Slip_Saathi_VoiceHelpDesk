package com.slipsaathi.repository;

import com.slipsaathi.domain.StaffUser;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StaffUserRepository extends JpaRepository<StaffUser, Long> {
  Optional<StaffUser> findByUsername(String username);
  List<StaffUser> findAllByOrderByIdAsc();
}
