"""Shared surface-building rules for the Paris skyline, street packs and roof maps."""


def underground_station(tags):
    # A negative layer alone can also describe a surface hall under a bridge.
    return tags.get('location') == 'underground' and (
        tags.get('railway') == 'station'
        or tags.get('public_transport') == 'station'
        or tags.get('station') == 'subway'
        or tags.get('building') in ('train_station', 'subway_station', 'station')
    )
