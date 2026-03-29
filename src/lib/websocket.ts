import { useEffect, useState, useRef } from "react";

export function useWebsocket(url: string) {
    const [messages, setMessages] = useState<any[]>([]);
    const [isConnected, setIsConnected] = useState(false);
    const wsRef = useRef<WebSocket | null>(null);

    useEffect(() => {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => setIsConnected(true);
        ws.onclose = () => setIsConnected(false);
        ws.onmessage = (event) => setMessages((prev) => [...prev, event.data]);

        return () => {
            ws.close();
        };
    }, [url]);

    const sendMessage = (msg: string) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(msg);
        }
    };

    return { messages, isConnected, sendMessage };
}
