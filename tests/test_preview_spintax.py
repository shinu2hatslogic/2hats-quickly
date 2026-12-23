import pytest

from app.routers.campaigns import PreviewRequest, preview_email
from tests.conftest import make_campaign, make_lead, make_sequence


@pytest.mark.asyncio
async def test_preview_keeps_original_fields_and_adds_analysis(session):
    campaign = await make_campaign(session)
    lead = await make_lead(session, name="Ada")
    seq = await make_sequence(
        session,
        campaign.id,
        subject="{{random: Hi | Hello}} {{name}}",
        body="{{random: Quick question | Checking in}}",
    )

    result = await preview_email(
        campaign.id,
        PreviewRequest(sequence_id=seq.id, lead_id=lead.id),
        db=session,
    )

    assert result["subject"]
    assert "Ada" in result["subject"]
    assert result["body"] in {"Quick question", "Checking in"}
    assert result["is_html"] is False
    assert result["sequence_position"] == 0
    assert "spins" not in result
    assert result["warnings"] == []
    assert result["variation_count"] == 4


@pytest.mark.asyncio
async def test_preview_spin_count_returns_samples_without_changing_first_spin_fields(session):
    campaign = await make_campaign(session)
    seq = await make_sequence(
        session,
        campaign.id,
        subject="{{random: Alpha | Beta | Gamma | Delta}}",
        body="{{random: One | Two | Three | Four}}",
    )

    result = await preview_email(
        campaign.id,
        PreviewRequest(sequence_id=seq.id, spin_count=5),
        db=session,
    )

    assert result["subject"]
    assert result["body"]
    assert result["spins"]
    assert result["spins"][0]["subject"] == result["subject"]
    assert result["spins"][0]["body"] == result["body"]
    assert 1 <= len(result["spins"]) <= 5
    assert result["variation_count"] == 16


@pytest.mark.asyncio
async def test_preview_warns_on_legacy_random_syntax_and_still_renders(session):
    campaign = await make_campaign(session)
    seq = await make_sequence(
        session,
        campaign.id,
        subject="{{RANDOM | Hi | Hello}}",
        body="Plain body",
    )

    result = await preview_email(
        campaign.id,
        PreviewRequest(sequence_id=seq.id),
        db=session,
    )

    assert result["subject"] == "{{RANDOM | Hi | Hello}}"
    assert any(w["code"] == "random_syntax" for w in result["warnings"])
