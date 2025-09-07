let localStream, pc, ws, myId, room, dataChannel;

const configuration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" }
  ],
};

// Join button
document.getElementById("joinBtn").onclick = async () => {
  try {
    myId = document.getElementById("name").value || "anon" + Math.floor(Math.random() * 1000);
    room = document.getElementById("room").value || "room123";
    
    // Disable join button while connecting
    const joinBtn = document.getElementById("joinBtn");
    joinBtn.disabled = true;
    joinBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Connecting...';
    joinBtn.classList.add('connecting');
    
    ws = new WebSocket("ws://" + location.host + "/ws");

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join", room: room, name: myId }));
      console.log("joined room " + room);
      joinBtn.innerHTML = '<i class="fas fa-check"></i> Connected';
      joinBtn.classList.remove('connecting');
    };

    ws.onmessage = async (message) => {
      const data = JSON.parse(message.data);
      console.log("ws onmessage", data);
      if (data.type === "offer") await onOffer(data);
      else if (data.type === "answer") await onAnswer(data);
      else if (data.type === "candidate") await onCandidate(data);
    };

    ws.onerror = (error) => {
      console.error("WebSocket error:", error);
      resetJoinButton();
      showNotification("Failed to connect to server", "error");
    };

    ws.onclose = () => {
      console.log("WebSocket connection closed");
      resetJoinButton();
    };

    // Capture local media
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    document.getElementById("localVideo").srcObject = localStream;

    document.getElementById("callBtn").disabled = false;
    document.getElementById("hangBtn").disabled = false;
    
    showNotification("Successfully joined room: " + room, "success");
  } catch (error) {
    console.error("Error joining room:", error);
    resetJoinButton();
    showNotification("Error accessing camera/microphone: " + error.message, "error");
  }
};

// Helper function to reset join button
function resetJoinButton() {
  const joinBtn = document.getElementById("joinBtn");
  joinBtn.disabled = false;
  joinBtn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Join Room';
  joinBtn.classList.remove('connecting');
}

// Call button
document.getElementById("callBtn").onclick = async () => {
  setupPeerConnection();
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  ws.send(JSON.stringify({ type: "offer", offer: offer, room: room, name: myId }));
  console.log("offer sent");
};

// Setup PeerConnection
function setupPeerConnection() {
  pc = new RTCPeerConnection(configuration);

  // Add local tracks
  localStream.getTracks().forEach(track => {
    pc.addTrack(track, localStream);
  });

  // Remote track
  pc.ontrack = (event) => {
    const remoteVideo = document.getElementById("remoteVideo");
    remoteVideo.srcObject = event.streams[0];
    showNotification("Remote user connected!", "success");
    
    // Hide the no-video placeholder
    const placeholder = document.querySelector('.no-video-placeholder');
    if (placeholder) {
      placeholder.style.display = 'none';
    }
  };

  // ICE candidates
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      ws.send(JSON.stringify({
        type: "candidate",
        candidate: event.candidate,
        room: room,
        name: myId,
      }));
      console.log("candidate sent");
    }
  };

  // Data channel (initiator)
  dataChannel = pc.createDataChannel("chat");
  setupDataChannel(dataChannel);

  // Data channel (receiver)
  pc.ondatachannel = (event) => {
    dataChannel = event.channel;
    setupDataChannel(dataChannel);
  };
}

// DataChannel setup
function setupDataChannel(channel) {
  channel.onopen = () => {
    console.log("Data channel opened");
    enableChat(true);
    showNotification("Chat is now available!", "success");
  };
  channel.onclose = () => {
    console.log("Data channel closed");
    enableChat(false);
  };
  channel.onmessage = (event) => {
    console.log("Data channel message", event.data);
    appendMessage("Peer", event.data);
  };
}

// Handle offer
async function onOffer(data) {
  if (!pc) setupPeerConnection();
  await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  ws.send(JSON.stringify({ type: "answer", answer: answer, room: room, name: myId }));
  console.log("answer sent");
}

// Handle answer
async function onAnswer(data) {
  if (!pc) return;
  await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
  console.log("answer received");
}

// Handle candidate
async function onCandidate(data) {
  if (!pc) return;
  try {
    await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
    console.log("candidate added");
  } catch (e) {
    console.error("Error adding ICE candidate", e);
  }
}

// Hang up
document.getElementById("hangBtn").onclick = () => {
  if (pc) { 
    pc.close(); 
    pc = null; 
  }
  if (ws) { 
    ws.close(); 
    ws = null; 
  }
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }
  
  // Reset video elements
  document.getElementById("localVideo").srcObject = null;
  document.getElementById("remoteVideo").srcObject = null;
  
  // Reset UI state
  resetJoinButton();
  document.getElementById("callBtn").disabled = true;
  document.getElementById("hangBtn").disabled = true;
  
  enableChat(false);
  showNotification("Call ended", "info");
  console.log("call ended");
};

// Notification system
function showNotification(message, type = 'info') {
  // Remove existing notifications
  const existingNotification = document.querySelector('.notification');
  if (existingNotification) {
    existingNotification.remove();
  }
  
  const notification = document.createElement('div');
  notification.className = `notification notification-${type}`;
  notification.innerHTML = `
    <i class="fas ${getNotificationIcon(type)}"></i>
    <span>${message}</span>
  `;
  
  document.body.appendChild(notification);
  
  // Auto remove after 5 seconds
  setTimeout(() => {
    if (notification.parentNode) {
      notification.remove();
    }
  }, 5000);
}

function getNotificationIcon(type) {
  switch(type) {
    case 'success': return 'fa-check-circle';
    case 'error': return 'fa-exclamation-circle';
    case 'warning': return 'fa-exclamation-triangle';
    default: return 'fa-info-circle';
  }
}

// Send chat message
document.getElementById("sendBtn").onclick = () => {
  const text = document.getElementById("chatInput").value;
  if (dataChannel && dataChannel.readyState === "open") {
    dataChannel.send(text);
    appendMessage("Me", text);
    document.getElementById("chatInput").value = "";
  }
};

// Allow Enter key to send chat message
document.getElementById("chatInput").onkeypress = (e) => {
  if (e.key === "Enter") {
    document.getElementById("sendBtn").click();
  }
};

// Append chat message
function appendMessage(who, text) {
  const div = document.createElement("div");
  div.innerHTML = `<strong>${who}:</strong> ${text}`;
  const messagesContainer = document.getElementById("messages");
  messagesContainer.appendChild(div);
  
  // Auto scroll to bottom
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// Enable/disable chat
function enableChat(enabled) {
  document.getElementById("chatInput").disabled = !enabled;
  document.getElementById("sendBtn").disabled = !enabled;
}
