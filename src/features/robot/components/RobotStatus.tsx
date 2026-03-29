export default function RobotStatus() {
    return (
        <div className="flex gap-4 mb-4 text-xs font-mono uppercase text-gray-400">
            <span className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-green-500"></div> System Online
            </span>
            <span className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-red-500"></div> Sensors Offline
            </span>
        </div>
    );
}
