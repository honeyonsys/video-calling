package com.app.videocall.handler;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

@Slf4j
@Component
public class SignalingHandler extends TextWebSocketHandler {

    private final ObjectMapper objectMapper = new ObjectMapper();
    
    // Map of Room Name -> Set of WebSocket Sessions
    private final Map<String, Set<WebSocketSession>> rooms = new ConcurrentHashMap<>();
    
    // Map of Session ID -> Room Name
    private final Map<String, String> sessionToRoom = new ConcurrentHashMap<>();
    
    // Map of Session ID -> Client ID (myId from JS)
    private final Map<String, String> sessionToClientId = new ConcurrentHashMap<>();

    public Map<String, Integer> getActiveRooms() {
        Map<String, Integer> activeRooms = new java.util.HashMap<>();
        rooms.forEach((name, sessions) -> activeRooms.put(name, sessions.size()));
        return activeRooms;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        log.info("New session established: {}", session.getId());
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        JsonNode payload = objectMapper.readTree(message.getPayload());
        String type = payload.get("type").asText();
        String sender = payload.get("sender").asText();
        
        if ("join".equals(type)) {
            String roomName = payload.get("room").asText();
            sessionToClientId.put(session.getId(), sender);
            joinRoom(session, roomName);
        } else {
            // Forward message to others in the same room
            String roomName = sessionToRoom.get(session.getId());
            if (roomName != null) {
                broadcastToRoom(roomName, session, message);
            }
        }
    }

    private void joinRoom(WebSocketSession session, String roomName) {
        rooms.computeIfAbsent(roomName, k -> new CopyOnWriteArraySet<>()).add(session);
        sessionToRoom.put(session.getId(), roomName);
        log.info("Client {} joined room {}", sessionToClientId.get(session.getId()), roomName);
    }

    private void broadcastToRoom(String roomName, WebSocketSession sender, TextMessage message) {
        Set<WebSocketSession> members = rooms.get(roomName);
        if (members != null) {
            for (WebSocketSession member : members) {
                if (!member.getId().equals(sender.getId()) && member.isOpen()) {
                    try {
                        member.sendMessage(message);
                    } catch (IOException e) {
                        log.error("Error sending message to {}: {}", member.getId(), e.getMessage());
                    }
                }
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        String clientId = sessionToClientId.remove(session.getId());
        String roomName = sessionToRoom.remove(session.getId());
        
        if (roomName != null && clientId != null) {
            Set<WebSocketSession> members = rooms.get(roomName);
            if (members != null) {
                members.remove(session);
                
                // Broadcast "leave" to others
                String leaveMessage = String.format("{\"type\":\"leave\", \"sender\":\"%s\"}", clientId);
                broadcastToRoom(roomName, session, new TextMessage(leaveMessage));
                
                if (members.isEmpty()) {
                    rooms.remove(roomName);
                }
            }
        }
        log.info("Client {} disconnected from room {}", clientId, roomName);
    }
}
