export const RobotService = {
    async speak(text: string, lang: string = "id", slow: boolean = false) {
        const res = await fetch(`/api/speak?text=${encodeURIComponent(text)}&lang=${lang}&slow=${slow}`);
        if (!res.ok) throw new Error("TTS fetch failed");
        return res.arrayBuffer();
    },
    async move(command: string) {
        const res = await fetch(`/api/move`, {
            method: "POST",
            body: JSON.stringify({ command }),
        });
        return res.json();
    }
};
