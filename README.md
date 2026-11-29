# Домашнее задание №3

План работы:

1. В minikube поднять ollama.
2. Внутри ollama установить и запустить модель qwen2.5:0.5b.
3. Подтвердить работоспособность модели: отправить запрос на естественном языке в развернутую модель. Получить ответ.
4. Импортировать [дашборд grafana](./grafana/ollama-llm-inference_rev1.json) для анализа состояния ollama.
5. Представить анализ трех статей по Kubernetes из https://arxiv.org/ .

## Структура проекта

```
k8s-ollama/
├── k8s/                          # Kubernetes-манифесты
│   ├── 00-namespace.yaml         # Namespace «ollama»
│   └── 10-stack.yaml             # Основной стек сервисов (см. ниже)
├── grafana/
│   └── ollama-llm-inference_rev1.json   # Дашборд Grafana для LLM-инференса
├── ollama/
│   ├── ask.json                 # Пример запроса к модели (Chat Completions API)
│   └── benchmark.js             # Сценарий k6 для нагрузочного тестирования
└── README.md
```

### Описание манифеста `k8s/10-stack.yaml`

Файл содержит все ресурсы кластера, размещённые в namespace `ollama`:

| Ресурс                                  | Назначение                                  | Доступный порт / Размер                    |
| --------------------------------------- | ------------------------------------------- | ------------------------------------------ |
| `Deployment/grafana`                    | Визуализация метрик, дашборды               | 3000                                       |
| `Deployment/ollama`                     | Локальная LLM-платформа (qwen2.5:0.5b)      | 11434                                      |
| `Deployment/ollama-exporter`            | Экспорт метрик Ollama в Prometheus          | ClusterIP (metrics at 9400. proxy at 9401) |
| `Deployment/prometheus`                 | Сбор и хранение временных рядов             | 9090                                       |
| `Deployment/open-webui`                 | Веб-интерфейс для чата с LLM                | 8080                                       |
| `ConfigMap/prometheus-config`           | Конфигурация scrape-задач Prometheus        | —                                          |
| `ConfigMap/grafana-config`              | Логин/пароль администратора Grafana         | —                                          |
| `ConfigMap/grafana-datasources`         | Авто-добавление Prometheus как datasource   | —                                          |
| `PersistentVolumeClaim/prometheus-data` | Хранение TSDB Prometheus                    | 20 Gi                                      |
| `PersistentVolumeClaim/open-webui-data` | Хранение данных OpenWebUI (чаты, настройки) | 10 Gi                                      |

### Связь компонентов

```mermaid
flowchart LR
    U[Пользователь] -->|HTTP :8080| OW[OpenWebUI\n:30080]
    OW -->|HTTP API\nchat completions| O[Ollama\n:11434]
    O -->|ответ| OW
    OW -->|ответ| U

    O -->|metrics| OE[Ollama Exporter\n:9400]
    OE -->|scrape :9400| P[Prometheus\n:9090]
    P -->|HTTP :3000| G[Grafana\n:30300]
```

### Нагрузочное тестирование

Сценарий `ollama/benchmark.js` (k6):

- **Endpoint**: `POST /api/chat` с `stream: false`
- **Модель**: `qwen2.5:0.5b`
- **Сценарий**: разгон до 5 vus → 1 мин @5 → разгон до 10 vus → 1 мин @10 → затухание
- **Пороги**: p95 < 5 с, доля ошибок < 10 %
- **Запуск**: `k6 run ollama/benchmark.js`
