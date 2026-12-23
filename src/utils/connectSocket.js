import { BASE_URL, WS_BASE_URL } from "@/constants/api";
import { authenticatedFetch } from "@/utils/authHelpers";

// The session cookie isn't sent to the WebSocket server in production, so each
// connection identifies the user with a short-lived ticket instead.
async function fetchTicket() {
  const res = await authenticatedFetch(`${BASE_URL}/chats/ws-ticket/`, {
    method: "POST",
  });
  if (!res.ok) return "";
  const { ticket } = await res.json();
  return ticket;
}

// Opens a WebSocket and passes it to onCreate. Returns a function that closes it.
export function connectSocket(path, onCreate) {
  let socket = null;
  let isClosed = false;

  fetchTicket()
    .then((ticket) => {
      if (isClosed) return;
      socket = new WebSocket(
        `${WS_BASE_URL}${path}?ticket=${encodeURIComponent(ticket)}`
      );
      onCreate(socket);
    })
    .catch((err) => console.error("Failed to open WebSocket:", err));

  return () => {
    isClosed = true;
    socket?.close();
  };
}
