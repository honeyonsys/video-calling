let localStream;
let peerConnections = {}; // Map of peerId -> RTCPeerConnection
let socket;
const myId = Math.random().toString(36).substr(2, 9);

const config = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ]
};

const videoGrid = document.getElementById('video-grid');

async function init() {
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        addVideoStream('local', localStream, true);
        setupWebSocket();
    } catch (err) {
        console.error('Error accessing media devices:', err);
        alert('Could not access camera/microphone. Please ensure you are using HTTPS and have given permissions.');
    }
}

function setupWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(`${protocol}//${window.location.host}/signal`);

    socket.onopen = () => {
        console.log('Connected to signaling server');
        sendSignal({ type: 'join', room: roomName, sender: myId });
    };

    socket.onmessage = async (event) => {
        const data = JSON.parse(event.data);
        const { type, sender, target, sdp, candidate } = data;

        if (target && target !== myId) return;

        switch (type) {
            case 'join':
                // New peer joined, initiate offer
                console.log('New peer joined:', sender);
                handleNewPeer(sender);
                break;
            case 'offer':
                await handleOffer(sender, sdp);
                break;
            case 'answer':
                await handleAnswer(sender, sdp);
                break;
            case 'candidate':
                await handleCandidate(sender, candidate);
                break;
            case 'leave':
                removePeer(sender);
                break;
        }
    };
}

function sendSignal(data) {
    socket.send(JSON.stringify(data));
}

async function handleNewPeer(peerId) {
    const pc = createPeerConnection(peerId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    sendSignal({ type: 'offer', target: peerId, sender: myId, sdp: offer });
}

async function handleOffer(peerId, sdp) {
    const pc = createPeerConnection(peerId);
    await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    sendSignal({ type: 'answer', target: peerId, sender: myId, sdp: answer });
}

async function handleAnswer(peerId, sdp) {
    const pc = peerConnections[peerId];
    if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    }
}

async function handleCandidate(peerId, candidate) {
    const pc = peerConnections[peerId];
    if (pc) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
    }
}

function createPeerConnection(peerId) {
    if (peerConnections[peerId]) return peerConnections[peerId];

    const pc = new RTCPeerConnection(config);
    peerConnections[peerId] = pc;

    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

    pc.onicecandidate = (event) => {
        if (event.candidate) {
            sendSignal({ type: 'candidate', target: peerId, sender: myId, candidate: event.candidate });
        }
    };

    pc.ontrack = (event) => {
        console.log('Received remote track from:', peerId);
        addVideoStream(peerId, event.streams[0]);
    };

    pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
            removePeer(peerId);
        }
    };

    return pc;
}

function addVideoStream(id, stream, isLocal = false) {
    let videoContainer = document.getElementById(`container-${id}`);
    if (!videoContainer) {
        videoContainer = document.createElement('div');
        videoContainer.id = `container-${id}`;
        videoContainer.className = 'video-container';
        
        const video = document.createElement('video');
        video.id = `video-${id}`;
        video.autoplay = true;
        video.playsInline = true;
        if (isLocal) video.muted = true;
        
        videoContainer.appendChild(video);
        videoGrid.appendChild(videoContainer);
        video.srcObject = stream;
    }
}

function removePeer(peerId) {
    if (peerConnections[peerId]) {
        peerConnections[peerId].close();
        delete peerConnections[peerId];
    }
    const videoContainer = document.getElementById(`container-${peerId}`);
    if (videoContainer) {
        videoContainer.remove();
    }
}

function toggleMute() {
    const audioTrack = localStream.getAudioTracks()[0];
    if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        document.getElementById('muteBtn').innerText = audioTrack.enabled ? 'Mute' : 'Unmute';
        document.getElementById('muteBtn').classList.toggle('btn-blue', !audioTrack.enabled);
    }
}

function toggleVideo() {
    const videoTrack = localStream.getVideoTracks()[0];
    if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        document.getElementById('videoBtn').innerText = videoTrack.enabled ? 'Stop Video' : 'Start Video';
        document.getElementById('videoBtn').classList.toggle('btn-blue', !videoTrack.enabled);
    }
}

// Initialize on load
init();
