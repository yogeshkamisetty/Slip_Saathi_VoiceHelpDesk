package com.slipsaathi.controller;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * Forwards React SPA routes (/admin, /staff, /lab, etc.) cleanly to index.html.
 */
@Controller
public class SpaForwardController {
  @GetMapping({"/admin", "/staff", "/lab", "/login", "/register"})
  public String forwardToSpa() {
    return "forward:/index.html";
  }
}
