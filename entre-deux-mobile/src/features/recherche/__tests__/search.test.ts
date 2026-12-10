import { describe, expect, it } from '@jest/globals'
import { escapeLike, excerptAround, normalizeSearchQuery, rankMembers, searchCommunities, searchMembers, searchPosts } from '../search'

const member = (id: string, username: string, display_name: string) => ({ id, username, display_name, avatar_path: null, job_search: null, city: null })

describe('normalizeSearchQuery', () => {
  it('retire les caractères de contrôle et le joker *, réduit les espaces, 50 caractères max', () => {
    expect(normalizeSearchQuery('  bon\u0000  plan*  ')).toBe('bon plan')
    expect(normalizeSearchQuery('a'.repeat(80))).toHaveLength(50)
    expect(normalizeSearchQuery(undefined)).toBe('')
    expect(normalizeSearchQuery(42)).toBe('')
  })
})

describe('escapeLike', () => {
  it('cherche %, _ et \\ littéralement', () => {
    expect(escapeLike('100%_sûr\\')).toBe('100\\%\\_sûr\\\\')
  })
})

describe('rankMembers', () => {
  it('pseudo exact, pseudo qui commence par, nom qui commence par, puis le reste ; sans doublon', () => {
    const rows = [
      member('1', 'mina_dev', 'Zoé Martin'),
      member('2', 'karim', 'Mina Benali'),
      member('3', 'mina', 'Mina Durand'),
      member('4', 'lucas', 'Lucas Amina'),
      member('3', 'mina', 'Mina Durand'),
    ]
    expect(rankMembers(rows, '@Mina').map((m) => m.id)).toEqual(['3', '1', '2', '4'])
  })

  it('respecte la limite', () => {
    const rows = Array.from({ length: 20 }, (_, i) => member(String(i), `user${i}`, `Membre ${i}`))
    expect(rankMembers(rows, 'user', 5)).toHaveLength(5)
  })
})

describe('excerptAround', () => {
  it('texte court : tel quel, sur une ligne', () => {
    expect(excerptAround('Bonjour\n\ntout le monde', 'tout')).toBe('Bonjour tout le monde')
  })

  it('texte long : extrait centré sur le terme, avec points de suspension', () => {
    const body = `${'a'.repeat(100)} alternance ${'b'.repeat(100)}`
    const excerpt = excerptAround(body, 'ALTERNANCE', 20)
    expect(excerpt.startsWith('…')).toBe(true)
    expect(excerpt.endsWith('…')).toBe(true)
    expect(excerpt).toContain('alternance')
    expect(excerpt.length).toBeLessThanOrEqual(20 * 2 + 'alternance'.length + 2)
  })

  it('terme absent d’un texte long : le début', () => {
    expect(excerptAround('c'.repeat(300), 'zzz', 10)).toBe(`${'c'.repeat(20)}…`)
  })
})

describe('recherches trop courtes', () => {
  it('aucune requête sous 2 caractères', async () => {
    await expect(searchMembers(' a ', 'moi')).resolves.toEqual([])
    await expect(searchCommunities('*')).resolves.toEqual([])
    await expect(searchPosts('')).resolves.toEqual([])
  })
})
