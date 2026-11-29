import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fakeMember, loading, renderApp, signedIn, signedOut } from '@/test/render'

describe('accès aux pages', () => {
  it('affiche l’écran de chargement tant que la session est inconnue', () => {
    renderApp('/', { auth: loading })
    expect(screen.getByRole('status', { name: 'Chargement' })).toBeInTheDocument()
  })

  it('renvoie un visiteur non connecté vers /login en mémorisant la page demandée', async () => {
    const { router } = renderApp('/historique?page=2', { auth: signedOut })
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?next=%2Fhistorique%3Fpage%3D2')
    expect(screen.getByRole('button', { name: /Se connecter avec Google/ })).toBeInTheDocument()
  })

  it('affiche la question du jour à un membre connecté, avec son avatar', () => {
    renderApp('/', { auth: signedIn(), member: fakeMember({ display_name: 'Alice Martin' }) })
    expect(screen.getByText("Pas de question aujourd'hui")).toBeInTheDocument()
    expect(screen.getByLabelText('Alice Martin')).toHaveTextContent('AM')
    expect(screen.getByRole('link', { name: 'Réglages' })).toHaveAttribute('href', '/reglages')
  })

  it('bloque un compte connecté qui n’est pas membre', () => {
    renderApp('/', { auth: signedIn('intrus@gmail.com'), member: null })
    expect(screen.getByRole('heading', { name: 'Accès réservé' })).toBeInTheDocument()
    expect(screen.getByText('intrus@gmail.com')).toBeInTheDocument()
    expect(screen.queryByText('Question du jour')).not.toBeInTheDocument()
  })

  it('affiche une 404 pour une route inconnue', () => {
    renderApp('/nimporte-quoi', { auth: signedIn(), member: fakeMember() })
    expect(screen.getByRole('heading', { name: 'Page introuvable' })).toBeInTheDocument()
  })
})

describe('page de connexion', () => {
  it('renvoie un membre déjà connecté vers la page demandée', async () => {
    const { router } = renderApp('/login?next=%2Fhistorique', {
      auth: signedIn(),
      member: fakeMember(),
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/historique'))
  })

  it('ignore une redirection externe dans ?next', async () => {
    const { router } = renderApp('/login?next=https%3A%2F%2Fevil.example', {
      auth: signedIn(),
      member: fakeMember(),
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('propose le panneau de connexion dev en local', async () => {
    renderApp('/login', { auth: signedOut })
    expect(await screen.findByRole('heading', { name: 'Dev local' })).toBeInTheDocument()
  })
})
