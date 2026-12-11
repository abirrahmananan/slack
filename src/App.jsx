import { lazy, Suspense } from 'react'
import { Routes, Route, Link, useLocation } from 'react-router-dom'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import ContactPopup from './components/ContactPopup'
import MetaPixelTracker from './components/MetaPixelTracker'
import { CartProvider } from './context/CartContext.jsx'

const Home = lazy(() => import('./Pages/Home.jsx'))
const Wallet = lazy(() => import('./Pages/Wallet.jsx'))
const Tshirt = lazy(() => import('./Pages/Tshirt.jsx'))
const CodFrom = lazy(() => import('./Pages/CodFrom.jsx'))
const Admin = lazy(() => import('./Pages/Admin.jsx'))
const ProductDetail = lazy(() => import('./Pages/ProductDetail.jsx'))
const Cart = lazy(() => import('./Pages/Cart.jsx'))
const Category = lazy(() => import('./Pages/Category.jsx'))

const NotFound = () => (
  <main className="mx-auto flex min-h-[60vh] max-w-3xl flex-col items-center justify-center px-5 py-20 text-center">
    <h1 className="text-3xl font-black text-gray-900">Page not found</h1>
    <p className="mt-3 text-gray-600">The page you requested does not exist.</p>
    <Link to="/" className="mt-6 rounded-lg bg-black px-6 py-3 font-semibold text-white hover:bg-red-600">
      Back to the store
    </Link>
  </main>
)

const App = () => {
  const location = useLocation()

  return (
    <CartProvider>
      <MetaPixelTracker />
      <Navbar />
      <Suspense fallback={<main role="status" className="min-h-[60vh] px-5 py-20 text-center text-gray-600">Loading page...</main>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/tshirt" element={<Tshirt />} />
          <Route path="/cod-from" element={<CodFrom />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/product/:productId" element={<ProductDetail />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/category/:slug" element={<Category />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <div className={location.pathname === '/admin' ? 'md:ml-64' : ''}>
        <Footer />
      </div>
      {location.pathname !== '/admin' && <ContactPopup />}
    </CartProvider>
  )
}
      

export default App