package com.slipsaathi.service;

import com.slipsaathi.domain.AuditLog;
import com.slipsaathi.repository.AuditLogRepository;
import java.time.Instant;
import org.springframework.stereotype.Service;

@Service
public class AuditService {
  private final AuditLogRepository auditRepo;

  public AuditService(AuditLogRepository auditRepo) {
    this.auditRepo = auditRepo;
  }

  public void log(
      String actorUsername,
      String actorRole,
      String action,
      String targetType,
      String targetId,
      String details) {
    AuditLog entry = new AuditLog();
    entry.setActorUsername(actorUsername);
    entry.setActorRole(actorRole);
    entry.setAction(action);
    entry.setTargetType(targetType);
    entry.setTargetId(targetId);
    entry.setDetails(details != null && details.length() > 395 ? details.substring(0, 395) : details);
    entry.setCreatedAt(Instant.now());
    auditRepo.save(entry);
  }
}
