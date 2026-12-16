import {
  GetAllParams,
  podcasts,
  SearchEpisodesParams,
  SearchParams,
  ShowParams,
} from '@/service/podcasts'
import {
  defaultCatalog,
  isExternalPodcastServiceActive,
  searchPodcastCatalog,
  type PodcastCatalogItem,
} from '@/service/podcast-catalog'

const emptyPodcastResponse = { podcasts: [], nextOffset: null }

function catalogToCard(p: PodcastCatalogItem) {
  return {
    id: p.id,
    title: p.title,
    author: p.author,
    episode_count: 0,
    image_url: p.imageUrl,
    coverArt: p.imageUrl,
    feedUrl: p.feedUrl,
    isCatalog: true,
  }
}

export async function getPodcastList(params: Required<GetAllParams>) {
  // Без внешнего сервиса подкастов — мобильный каталог (открытые RSS)
  if (!isExternalPodcastServiceActive() && params.page === 1) {
    const list = defaultCatalog().map(catalogToCard)
    return { podcasts: list as any[], nextOffset: null }
  }
  const response = await podcasts.getAll(params)
  if (!response) {
    if (params.page === 1) {
      return {
        podcasts: defaultCatalog().map(catalogToCard) as any[],
        nextOffset: null,
      }
    }
    return emptyPodcastResponse
  }
  if (!response.data) {
    if (params.page === 1) {
      return {
        podcasts: defaultCatalog().map(catalogToCard) as any[],
        nextOffset: null,
      }
    }
    return emptyPodcastResponse
  }

  let nextOffset: number | null = null
  if (response.next_page_url !== null) {
    nextOffset = params.page + 1
  }

  return {
    podcasts: response.data,
    nextOffset,
  }
}

export async function getPodcast(id: string) {
  const response = await podcasts.getOne(id)

  if (!response) return null
  if (!response.podcast) return null

  return response.podcast
}

const emptyEpisodeResponse = { episodes: [], count: null, nextOffset: null }

export async function getPodcastEpisodes(
  id: string,
  params: Required<ShowParams>,
) {
  const response = await podcasts.getOne(id, params)

  if (!response) return emptyEpisodeResponse
  if (!response.episodes.data) return emptyEpisodeResponse

  let nextOffset: number | null = null
  if (response.episodes.next_page_url !== null) {
    nextOffset = params.page + 1
  }

  return {
    episodes: response.episodes.data,
    count: response.podcast.episode_count,
    nextOffset,
  }
}

export async function searchEpisodes(
  podcastId: string,
  params: Required<SearchEpisodesParams>,
) {
  const response = await podcasts.searchEpisodes(podcastId, params)

  if (!response) return emptyEpisodeResponse
  if (!response.data) return emptyEpisodeResponse

  let nextOffset: number | null = null
  if (response.next_page_url !== null) {
    nextOffset = params.page + 1
  }

  return {
    episodes: response.data,
    count: null,
    nextOffset,
  }
}

export async function searchPodcasts(params: Required<SearchParams>) {
  // Поиск как в мобильном: iTunes + Podster + pc.st
  if (!isExternalPodcastServiceActive()) {
    const list = (await searchPodcastCatalog(params.query)).map(catalogToCard)
    return { podcasts: list as any[], nextOffset: null }
  }
  const response = await podcasts.search(params)
  if (!response?.data) {
    const list = (await searchPodcastCatalog(params.query)).map(catalogToCard)
    if (list.length > 0) {
      return { podcasts: list as any[], nextOffset: null }
    }
    return emptyPodcastResponse
  }

  let nextOffset: number | null = null
  if (response.next_page_url !== null) {
    nextOffset = params.page + 1
  }

  return {
    podcasts: response.data,
    nextOffset,
  }
}
