import { ISidebarItem } from '@/app/layout/sidebar'
import { SidebarMainItem } from './main-item'

/**
 * «Подкасты» — обычный пункт сайдбара: сразу открывает страницу подкастов
 * с подвкладками Каталог / Избранное / Скачанное (без старого подменю
 * «Просмотр / Новые выпуски», которое вело на серверный сервис подкастов).
 */
export function SidebarPodcastItem({ item }: { item: ISidebarItem }) {
  return <SidebarMainItem item={item} />
}
