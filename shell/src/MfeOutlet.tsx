import { lazy, Suspense } from 'react'
import { matchPath, useLocation } from 'react-router'
import { CART, PRODUCT, shellRoutes, USER, type Mount } from './shellRoutes'
import MfeSkeleton from './MfeSkeleton'


const ProductApp = lazy(() => import('productMfe/App'))
const CartApp = lazy(() => import('cartMfe/App'))
const UserApp = lazy(() => import('userMfe/App'))


function RemoteApp(mount: Mount) {
  switch (mount.mfe) {
    case PRODUCT:
      return <ProductApp page={mount.page} />
    case CART:
      return <CartApp />
    case USER:
      return <UserApp page={mount.page} />
  }
}

export default function MfeOutlet() {
  const { pathname } = useLocation()
  const matched = shellRoutes.find((route) => matchPath(route.path, pathname))

  if (!matched) return null

  return matched.mount.map((mount) => (
    <section key={mount.mfe} data-mfe={mount.mfe}>
      <Suspense fallback={<MfeSkeleton name={mount.mfe} />}>
        {RemoteApp(mount)}
      </Suspense>
    </section>
  ))
}
