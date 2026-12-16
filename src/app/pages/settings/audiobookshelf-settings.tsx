import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAudiobookshelf } from '@/store/audiobookshelf.store'
import { Button } from '@/app/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/app/components/ui/card'
import { Input } from '@/app/components/ui/input'
import { Switch } from '@/app/components/ui/switch'
import { Label } from '@/app/components/ui/label'
import { toast } from 'react-toastify'
import {
  AlertTriangle,
  CheckCircle2,
  Library,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react'

export default function AudiobookshelfSettings() {
  const navigate = useNavigate()
  const {
    config,
    brainAvailable,
    refreshBrainAvailability,
    setEnabled,
    setUrl,
    setApiKey,
    testConnection,
    resetConfig,
  } = useAudiobookshelf()

  useEffect(() => {
    void refreshBrainAvailability(true)
  }, [])
  
  const [urlInput, setUrlInput] = useState(config.url)
  const [apiKeyInput, setApiKeyInput] = useState(config.apiKey)
  const [isTesting, setIsTesting] = useState(false)

  const handleTestConnection = async () => {
    setIsTesting(true)
    setUrl(urlInput)
    setApiKey(apiKeyInput)
    
    const success = await testConnection()
    
    if (success) {
      toast('Подключение к Audiobookshelf успешно', { type: 'success' })
      setEnabled(true)
    } else {
      toast('Не удалось подключиться к Audiobookshelf', { type: 'error' })
      setEnabled(false)
    }
    
    setIsTesting(false)
  }

  const handleSave = () => {
    setUrl(urlInput)
    setApiKey(apiKeyInput)
    toast('Настройки сохранены', { type: 'success' })
  }

  const handleReset = () => {
    resetConfig()
    setUrlInput('')
    setApiKeyInput('')
    toast('Настройки сброшены', { type: 'info' })
  }

  return (
    <Card id="audiobookshelf" className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Library className="h-5 w-5" />
          Audiobookshelf
          {brainAvailable && !(config.enabled && config.isConnected) && (
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
              через мозг
            </span>
          )}
        </CardTitle>
        <CardDescription>
          Интеграция с сервером Audiobookshelf для аудиокниг. Локальная настройка
          приоритетнее; если её нет — книги подхватываются с KumaFlow Brain.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {(brainAvailable || (config.enabled && config.isConnected)) && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 p-3">
            <div className="text-sm">
              {config.enabled && config.isConnected
                ? 'Книги: локальный Audiobookshelf'
                : 'Книги: интеграция активна на KumaFlow Brain'}
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate('/audiobooks')}
              className="gap-1.5"
            >
              <Library className="h-4 w-4" />
              Книги
            </Button>
          </div>
        )}
        {/* Переключатель */}
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-base">Включить Audiobookshelf</Label>
            <p className="text-sm text-muted-foreground">
              Синхронизация с вашим сервером Audiobookshelf
            </p>
          </div>
          <Switch
            checked={config.enabled && config.isConnected}
            onCheckedChange={setEnabled}
            disabled={!config.isConnected}
          />
        </div>

        {/* URL сервера */}
        <div className="space-y-2">
          <Label htmlFor="abs-url">URL сервера</Label>
          <Input
            id="abs-url"
            type="url"
            placeholder="http://localhost:13378"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Например: http://localhost:13378 или https://audiobooks.example.com
          </p>
        </div>

        {/* API ключ */}
        <div className="space-y-2">
          <Label htmlFor="abs-apikey">API ключ</Label>
          <Input
            id="abs-apikey"
            type="password"
            placeholder="Введите API ключ"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Создайте API ключ в настройках Audiobookshelf
          </p>
        </div>

        {/* Кнопки */}
        <div className="flex gap-2">
          <Button 
            onClick={handleTestConnection} 
            variant="secondary"
            disabled={isTesting || !urlInput || !apiKeyInput}
            className="flex-1"
          >
            {isTesting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Проверка...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                Проверить подключение
              </>
            )}
          </Button>
          
          <Button 
            onClick={handleSave} 
            variant="secondary"
            className="flex-1 gap-1.5"
          >
            <Save className="h-4 w-4" />
            Сохранить
          </Button>
        </div>

        {/* Статус подключения */}
        {config.isConnected && (
          <div className="text-sm text-green-600 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            <span>Подключено к {config.url}</span>
          </div>
        )}

        {!config.isConnected && (config.url || config.apiKey) && (
          <div className="text-sm text-orange-600 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            <span>Не подключено. Проверьте настройки.</span>
          </div>
        )}

        {/* Кнопка сброса */}
        <div className="pt-4 border-t">
          <Button onClick={handleReset} variant="outline" className="w-full gap-1.5">
            <RotateCcw className="h-4 w-4" />
            Сбросить настройки
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
