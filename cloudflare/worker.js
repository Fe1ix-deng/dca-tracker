import { handleQuotesRequest } from './quotes.js'

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url)
    if (url.pathname === '/api/quotes') {
      return handleQuotesRequest(request, env)
    }
    return env.ASSETS.fetch(request)
  },
}
