import { NextRequest, NextResponse } from "next/server";
import { getAudioUrl } from "google-tts-api";

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const text = searchParams.get("text");
    const slowStr = searchParams.get("slow") || "false";
    const lang = searchParams.get("lang") || "id";

    if (!text) {
        return NextResponse.json({ error: "Missing text query parameter" }, { status: 400 });
    }

    try {
        // Generate URL for the audio
        const url = getAudioUrl(text, {
            lang: lang as string, // Configurable language
            slow: slowStr === "true", // Configurable speed preset via Google
            host: "https://translate.google.com",
        });

        // Fetch the audio buffer from Google 
        const audioResponse = await fetch(url);

        if (!audioResponse.ok) {
            throw new Error(`Google TTS API returned ${audioResponse.status}`);
        }

        const audioBuffer = await audioResponse.arrayBuffer();

        // Return the audio as a downloadable stream so Web Audio can decode it directly
        return new NextResponse(audioBuffer, {
            headers: {
                "Content-Type": "audio/mpeg",
                "Content-Length": audioBuffer.byteLength.toString(),
                "Cache-Control": "public, max-age=86400",
            },
        });

    } catch (error) {
        console.error("TTS API Error:", error);
        return NextResponse.json({ error: "Failed to generate TTS" }, { status: 500 });
    }
}
