import { Link } from 'react-router'
import { linkClassName } from '@/lib/styles'

function HomeLink() {
  return (
    <Link to="/" className={linkClassName}>
      На главную
    </Link>
  )
}

export { HomeLink }
