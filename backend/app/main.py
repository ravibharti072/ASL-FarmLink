"""FastAPI application factory and entrypoint for ASL FarmLink."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging, get_logger
from app.middleware.request_id import RequestIDMiddleware
from app.middleware.security_headers import SecurityHeadersMiddleware
from app.routers import auth as auth_router
from app.routers import claims as claims_router
from app.routers import customers as customers_router
from app.routers import documents as documents_router
from app.routers import employees as employees_router
from app.routers import farmer_portal as farmer_portal_router
from app.routers import farmers as farmers_router
from app.routers import finance as finance_router
from app.routers import health as health_router
from app.routers import logistics as logistics_router
from app.routers import orders as orders_router
from app.routers import packaging as packaging_router
from app.routers import packing as packing_router
from app.routers import pricing as pricing_router
from app.routers import procurement as procurement_router
from app.routers import products as products_router
from app.routers import reports as reports_router
from app.routers import roles as roles_router
from app.routers import search as search_router
from app.routers import security as security_router
from app.routers import system as system_router
from app.routers import users as users_router
from app.routers import warehouse as warehouse_router
from app.routers import whatsapp as whatsapp_router

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Application startup and shutdown lifecycle."""
    settings = get_settings()
    logger.info(
        "application_starting",
        app_name=settings.APP_NAME,
        environment=settings.APP_ENV,
        version=settings.APP_VERSION,
    )
    yield
    logger.info("application_shutting_down", app_name=settings.APP_NAME)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    app_settings = settings or get_settings()
    configure_logging(
        log_level=app_settings.LOG_LEVEL,
        log_format=app_settings.LOG_FORMAT,
    )

    app = FastAPI(
        title=app_settings.APP_NAME,
        description=(
            "B2B Agricultural Supply Chain Management & Automation Platform by Aerostate Lab."
        ),
        version=app_settings.APP_VERSION,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )

    # Middleware (outermost runs first on request)
    if app_settings.is_production and app_settings.allowed_hosts_list:
        app.add_middleware(
            TrustedHostMiddleware,
            allowed_hosts=app_settings.allowed_hosts_list,
        )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID", "X-CSRF-Token"],
    )
    app.add_middleware(
        SecurityHeadersMiddleware,
        allowed_origins=app_settings.cors_origins_list,
        api_prefix=app_settings.API_V1_PREFIX,
    )
    app.add_middleware(RequestIDMiddleware)

    # Global exception handlers
    register_exception_handlers(app)

    # Versioned API router (/api/v1)
    api_v1_router = APIRouter(prefix=app_settings.API_V1_PREFIX)
    api_v1_router.include_router(health_router.router)
    api_v1_router.include_router(auth_router.router)
    api_v1_router.include_router(claims_router.router)
    api_v1_router.include_router(customers_router.router)
    api_v1_router.include_router(documents_router.router)
    api_v1_router.include_router(employees_router.router)
    api_v1_router.include_router(farmers_router.router)
    api_v1_router.include_router(farmer_portal_router.router)
    api_v1_router.include_router(products_router.router)
    api_v1_router.include_router(reports_router.router)
    api_v1_router.include_router(pricing_router.router)
    api_v1_router.include_router(orders_router.router)
    api_v1_router.include_router(procurement_router.router)
    api_v1_router.include_router(warehouse_router.router)
    api_v1_router.include_router(packaging_router.router)
    api_v1_router.include_router(packing_router.router)
    api_v1_router.include_router(logistics_router.router)
    api_v1_router.include_router(finance_router.router)
    api_v1_router.include_router(whatsapp_router.router)
    api_v1_router.include_router(search_router.router)
    api_v1_router.include_router(users_router.router)
    api_v1_router.include_router(roles_router.router)
    api_v1_router.include_router(security_router.router)
    api_v1_router.include_router(system_router.router)
    app.include_router(api_v1_router)

    return app


app = create_app()
