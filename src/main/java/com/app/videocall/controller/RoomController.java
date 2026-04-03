package com.app.videocall.controller;

import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

@Controller
public class RoomController {

    private final com.app.videocall.handler.SignalingHandler signalingHandler;

    public RoomController(com.app.videocall.handler.SignalingHandler signalingHandler) {
        this.signalingHandler = signalingHandler;
    }

    @GetMapping("/")
    public String index(Model model) {
        model.addAttribute("activeRooms", signalingHandler.getActiveRooms());
        return "index";
    }

    @GetMapping("/{roomName}")
    public String joinRoom(@PathVariable String roomName, Model model) {
        model.addAttribute("roomName", roomName);
        return "room";
    }
}
