import { client } from './generated/client.gen'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? ''

client.setConfig({
  baseUrl: apiBaseUrl,
})

export { client }
