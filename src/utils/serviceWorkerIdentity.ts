/**
 * Service Worker 身份探测协议：开发服务器清理历史 Worker 前，
 * 通过 MessageChannel 发送该消息，只有应答 SW_IDENTITY_RESPONSE 的 Worker 才视为 MoviePilot 所有。
 */
export const SW_IDENTITY_MESSAGE = 'GET_SW_IDENTITY'

/** Worker 对身份探测的固定应答。 */
export const SW_IDENTITY_RESPONSE = { app: 'moviepilot' } as const
