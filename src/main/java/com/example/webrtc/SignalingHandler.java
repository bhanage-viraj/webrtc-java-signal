package com.example.webrtc;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

@Component
public class SignalingHandler extends TextWebSocketHandler {
    private final Map<String, Set<WebSocketSession>> rooms = new HashMap<>();
    private final ObjectMapper mapper = new ObjectMapper();

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        String room = (String) session.getAttributes().get("room");
        if (room != null) {
            rooms.getOrDefault(room, Collections.emptySet()).remove(session);
        }
    }

    @Override
    public void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        Map<String, Object> msg = mapper.readValue(message.getPayload(), Map.class);
        String type = (String) msg.get("type");
        String room = (String) msg.get("room");

        if ("join".equals(type)) {
            rooms.computeIfAbsent(room, k -> new HashSet<>()).add(session);
            session.getAttributes().put("room", room);
            System.out.println("User joined room: " + room);
            return;
        }

        String to = (String) msg.get("to");
        Set<WebSocketSession> participants = rooms.getOrDefault(room, Collections.emptySet());

        for (WebSocketSession participant : participants) {
            if (participant == session) continue;

            if (to != null) {
                String participantId = (String) participant.getAttributes().get("id");
                if (!to.equals(participantId)) {
                    continue;
                }
            }

            participant.sendMessage(new TextMessage(mapper.writeValueAsString(msg)));
        }
    }
}
