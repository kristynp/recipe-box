// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { axeViolations, copyIndexHtmlLangAndTitle } from './test-utils'

beforeEach(copyIndexHtmlLangAndTitle)
afterEach(cleanup)

describe('App shell', () => {
  it('has one h1, a main landmark and the recipes section', () => {
    render(<App />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Recipe Box' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Recipes' })).toBeInTheDocument()
  })

  it('has no axe violations', async () => {
    render(<App />)
    expect(await axeViolations()).toEqual([])
  })
})
