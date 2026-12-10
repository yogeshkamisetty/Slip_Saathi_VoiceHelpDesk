package com.slipsaathi.repository;

import com.slipsaathi.domain.SmsNotification;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SmsNotificationRepository extends JpaRepository<SmsNotification, Long> {
  List<SmsNotification> findTop15ByMobileNumberOrderByCreatedAtDesc(String mobileNumber);
  List<SmsNotification> findTop20ByOrderByCreatedAtDesc();
}
