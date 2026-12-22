import { render } from '@testing-library/react'
import { createElement } from 'react'
import { MemoryRouter } from 'react-router'
import App from '@/App'

export function renderAt(path = '/') {
  return render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(App)))
}
