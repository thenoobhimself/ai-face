import { createBrowserRouter } from 'react-router'
import { createRoutes, type RouterContext } from './routes'

export function createAppRouter(ctx: RouterContext) {
  return createBrowserRouter(createRoutes(ctx))
}
