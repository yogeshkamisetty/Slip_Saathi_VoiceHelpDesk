package com.slipsaathi.controller;

import com.slipsaathi.dto.KioskDtos.MetricsSummaryResponse;
import com.slipsaathi.dto.StaffDtos.*;
import com.slipsaathi.security.StaffPrincipal;
import com.slipsaathi.service.MetricsService;
import com.slipsaathi.service.OnboardingService;
import com.slipsaathi.service.TransactionService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
@PreAuthorize("hasAnyRole('ADMIN','SUB_MANAGER','OFFICER')")
public class StaffController {
  private final TransactionService transactionService;
  private final OnboardingService onboardingService;
  private final MetricsService metricsService;

  public StaffController(
      TransactionService transactionService,
      OnboardingService onboardingService,
      MetricsService metricsService) {
    this.transactionService = transactionService;
    this.onboardingService = onboardingService;
    this.metricsService = metricsService;
  }

  @GetMapping("/tickets")
  public Map<String, List<TicketViewDto>> listTickets(
      @RequestParam(value = "branch", required = false) String branch,
      @AuthenticationPrincipal StaffPrincipal principal) {
    return Map.of("tickets", transactionService.listTickets(principal, branch));
  }

  @PatchMapping("/tickets/{id}")
  public ResponseEntity<Void> markServedLegacy(
      @PathVariable("id") String id,
      @AuthenticationPrincipal StaffPrincipal principal) {
    transactionService.serveTicket(id, principal);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/staff/tickets/{id}/serve")
  public TicketViewDto serveTicket(
      @PathVariable("id") String id,
      @AuthenticationPrincipal StaffPrincipal principal) {
    return transactionService.serveTicket(id, principal);
  }

  @PostMapping("/staff/tickets/{id}/approve")
  @PreAuthorize("hasAnyRole('ADMIN','SUB_MANAGER')")
  public TicketViewDto approveTicket(
      @PathVariable("id") String id,
      @Valid @RequestBody ApproveTicketRequest req,
      @AuthenticationPrincipal StaffPrincipal principal) {
    return transactionService.approveTicket(id, req.approve(), req.remarks(), principal);
  }

  @GetMapping("/staff/accounts")
  public List<AccountApplicationDto> listAccounts(
      @RequestParam(value = "status", required = false) String status,
      @AuthenticationPrincipal StaffPrincipal principal) {
    return onboardingService.listAccountsForStaff(principal, status);
  }

  @PostMapping("/staff/accounts/{id}/verify")
  @PreAuthorize("hasAnyRole('ADMIN','SUB_MANAGER')")
  public AccountApplicationDto verifyAccount(
      @PathVariable("id") Long id,
      @Valid @RequestBody VerifyKycRequest req,
      @AuthenticationPrincipal StaffPrincipal principal) {
    return onboardingService.verifyOrRejectAccount(id, req.approve(), req.remarks(), principal);
  }

  @GetMapping("/metrics")
  public MetricsSummaryResponse getMetrics() {
    return metricsService.getSummary();
  }

  @GetMapping("/staff/ledger")
  @PreAuthorize("hasAnyRole('ADMIN','SUB_MANAGER')")
  public List<LedgerEntryDto> getLedger(@AuthenticationPrincipal StaffPrincipal principal) {
    return transactionService.listRecentLedger(principal);
  }
}
