package com.slipsaathi.repository;

import com.slipsaathi.domain.OtpChallenge;
import java.time.Instant;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OtpChallengeRepository extends JpaRepository<OtpChallenge, String> {
  Optional<OtpChallenge> findTopByMobileNumberOrderByCreatedAtDesc(String mobileNumber);
  Optional<OtpChallenge> findByVerificationToken(String verificationToken);
  long countByMobileNumberAndCreatedAtAfter(String mobileNumber, Instant since);
}
