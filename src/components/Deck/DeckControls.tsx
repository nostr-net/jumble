import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useDeck } from '@/providers/DeckProvider'
import dialogService from '@/services/dialog.service'
import { Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export default function DeckControls({ onAddColumn }: { onAddColumn: () => void }) {
  const { t } = useTranslation()
  const { decks, activeDeckId, addDeck, renameDeck, removeDeck, switchDeck } = useDeck()
  const activeName = decks.find((deck) => deck.id === activeDeckId)?.name || t('Deck')

  const handleNew = async () => {
    const name = await dialogService.prompt(t('Enter deck name'))
    if (name?.trim()) addDeck(name.trim())
  }

  const handleRename = async () => {
    const name = await dialogService.prompt(t('Enter deck name'), activeName)
    if (name?.trim()) renameDeck(activeDeckId, name.trim())
  }

  const handleDelete = async () => {
    if (await dialogService.confirm(t('Delete deck "{{name}}"?', { name: activeName }))) {
      removeDeck(activeDeckId)
    }
  }

  return (
    <div className="flex w-12 shrink-0 flex-col items-center gap-2 py-3">
      <Button variant="ghost" size="icon" title={t('Add column')} onClick={onAddColumn}>
        <Plus />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" title={t('Decks')}>
            <Layers />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuRadioGroup value={activeDeckId} onValueChange={switchDeck}>
            {decks.map((deck) => (
              <DropdownMenuRadioItem key={deck.id} value={deck.id}>
                <span dir="auto" className="max-w-60 truncate">
                  {deck.name || t('Deck')}
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={handleNew}>
            <Plus />
            {t('New deck')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleRename}>
            <Pencil />
            {t('Rename')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleDelete} disabled={decks.length === 1}>
            <Trash2 />
            {t('Delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
