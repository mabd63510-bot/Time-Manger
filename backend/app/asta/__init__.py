"""ASTA wiring: adapters from the AI layer's ports to the application services, SQLite-backed
stores for pending confirmations, metrics and conversations, and the runtime built in ``main``.

``app/ai`` stays free of database code; everything that touches ``app/services`` lives here.
"""
