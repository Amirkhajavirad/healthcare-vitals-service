from fastapi import APIRouter

from app.api.v1 import alerts, health, observations, patients

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(observations.router)
api_router.include_router(patients.router)
api_router.include_router(alerts.router)
